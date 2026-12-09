import { randomUUID } from 'node:crypto';
import {
    HttpError,
    isValidPokemonId,
    isValidMoveId,
    isValidPlayerId,
    sendError
 } from './validation.js';
import { fetchJson, getMove, rollAccuracy, getEffectiveness } from './moveController.js';
import {
    CRASH_MOVES,
    ENDURE_MOVES,
    PROTECT_MOVES,
    RESIDUAL,
    calculateDamage,
    canBeStatused,
    hasStab,
    isStatusMove,
    moveStatus,
    rollChance,
    rollCritical,
    rollDamage,
    statusMessages,
    toBattleStats,
} from './damage.js';
import { getSpecies } from './pokemonController.js';
import { COMPUTER_PLAYER_ID, findMissingPlayers, findPokemonById, saveXpGains } from '../store.js';
import { STARTER_LEVEL, clampLevel, gainXp, xpYield } from '../leveling.js';
import { getBattle, saveBattle, updateBattle } from '../battleStore.js';

// battle = {
//     id: String,
//     status: 'waiting' | 'active' | 'finished',   'waiting' while teams are picked
//     turn: Number,
//     players: { [playerId]: hand },          player ids are players table UUIDs
//     pendingActions: { [playerId]: action },   cleared once both players have acted
//     winnerId: UUID | null,
//     endReason: 'fainted' | 'forfeit' | 'cancelled' | null,   winnerId is null if both sides faint at once
//     log: [{ turn, playerId, action, details }],   action is also 'residual' for end of turn status damage
//     createdAt: String,
//     updatedAt: String
// }

// hand = {
//     playerId: String,
//     isComputer: Boolean,       the server picks this player's team and actions
//     team: [battlePokemon],     up to MAX_TEAM_SIZE
//     activePokemonId: Number,   species id, unique within one team; null until the battle starts
//     items: [{ name, quantity }],
//     mustSwitch: Boolean        true after the active pokemon faints
// }

// battlePokemon = pokedex pokemon + {
//     battleStats: stats,        level 50 stats, used for damage, speed and hp
//     maxHp: Number,             battleStats.hp
//     currentHp: Number,         starts at maxHp and survives switching out
//     fainted: Boolean,
//     status: null | 'burn' | 'poison' | 'toxic',   lasts the whole battle
//     toxicCounter: Number,      toxic damage is toxicCounter/16 of maxHp, going up each turn
//     sturdyUsed: Boolean,       survives one knockout hit at 1 HP from full hp, once per battle
//     protected: Boolean,        used protect this turn
//     enduring: Boolean,         used endure this turn
//     protectStreak: Number      protect/endure used this many turns in a row; each repeat is 1/3 as likely to work
//     pp: { [moveName]: Number } PP left for each move used so far; a move not in here has its full PP
//     level: Number,             from the pokedex; battle stats and damage use it
//     facedBy: [Number],         ids of opposing pokemon that were in battle at the same time, for sharing xp
// }

// Once a battle ends, battle.xpGains = { [playerId]: [gain] } lists what each of a player's
// pokemon earned (see gainXp in leveling.js); it's saved to their pokedex once.

// action = { type: 'attack', moveId } | { type: 'switch', pokemonId } | { type: 'item', itemName, pokemonId }
//        | { type: 'pass' }   only the computer, when its pokemon knows no moves

// How much each item heals. Placeholder until items are fleshed out.
const itemHealing = {
    potion: 20,
    'super-potion': 50,
};

const MAX_TEAM_SIZE = 6;

// Used when every move is out of PP, as in the games. It never runs out.
const STRUGGLE = 'struggle';

// PP left for a move, or undefined if it hasn't been used yet (so it has its full PP).
const ppLeft = (pokemon, moveName) => pokemon.pp?.[moveName];
const hasPpLeft = (pokemon, moveName) => ppLeft(pokemon, moveName) !== 0;
const mustStruggle = (pokemon) =>
    pokemon.learnedMoves.length > 0 && pokemon.learnedMoves.every((m) => !hasPpLeft(pokemon, m.name));
const COMPUTER_ID = COMPUTER_PLAYER_ID;
// What POST /battle's `opponent` is set to for a battle against the computer
const VS_COMPUTER = 'computer';
// Pokemon ids the computer can pick from. Matches the range isValidPokemonId accepts.
const COMPUTER_POKEMON_IDS = Array.from({ length: 150 }, (_, i) => i + 1);

// POST /battle body = {
//     playerIds: [UUID, UUID]        or [UUID] with opponent: 'computer'
//     opponent: 'computer'           optional
//     items: { [playerId]: [{ name, quantity }] } optional
// }
// Starts in 'waiting' with empty teams. Fill them with POST /battle/:id/team.
export const createBattle = async (req, res) => {
    const { playerIds, opponent, items = {} } = req.body ?? {};
    const vsComputer = opponent === VS_COMPUTER;

    if (opponent !== undefined && !vsComputer) {
        res.status(400).send({ error: "opponent must be 'computer' or left out." });
        return;
    }
    const playerCount = vsComputer ? 1 : 2;
    if (!Array.isArray(playerIds) || playerIds.length !== playerCount || !playerIds.every(isValidPlayerId)) {
        res.status(400).send({
            error: vsComputer
                ? 'playerIds must be an array with one player id (a UUID) when playing the computer.'
                : 'playerIds must be an array of two player ids (UUIDs).',
        });
        return;
    }
    if (playerIds[0] === playerIds[1]) {
        res.status(400).send({ error: 'A player cannot battle themselves.' });
        return;
    }
    if (playerIds.includes(COMPUTER_ID)) {
        res.status(400).send({ error: `${COMPUTER_ID} is reserved for the computer player.` });
        return;
    }
    const missing = await findMissingPlayers(playerIds);
    if (missing.length > 0) {
        res.status(404).send({ error: `Player not found: ${missing.join(', ')}.` });
        return;
    }

    const players = {};
    for (const playerId of playerIds) {
        const playerItems = items[playerId] ?? [];
        if (!Array.isArray(playerItems) || !playerItems.every(isValidItem)) {
            res.status(400).send({ error: `items.${playerId} must be an array of { name, quantity } for known items.` });
            return;
        }
        players[playerId] = newHand(playerId, playerItems.map(({ name, quantity }) => ({ name, quantity })));
    }
    if (vsComputer) {
        players[COMPUTER_ID] = { ...newHand(COMPUTER_ID, []), isComputer: true };
    }

    const now = new Date().toISOString();
    const battle = {
        id: randomUUID(),
        status: 'waiting',
        turn: 1,
        players,
        pendingActions: {},
        winnerId: null,
        endReason: null,
        log: [],
        createdAt: now,
        updatedAt: now,
    };
    await saveBattle(battle);
    res.status(201).send(toBattleView(battle));
}

// POST /battle/:id/team body = { playerId, pokemonId }
// Adds a pokemon from the pokedex to the player's team before the battle starts.
export const addToTeam = (req, res) =>
    withBattle(req, res, 'Error adding to team:', async (battle, playerId, res) => {
        const { pokemonId } = req.body;
        const hand = battle.players[playerId];

        if (!isValidPokemonId(pokemonId)) {
            res.status(400).send({ error: 'pokemonId must be an integer between 0 and 150.' });
            return;
        }
        if (findTeamPokemon(hand, Number(pokemonId))) {
            res.status(400).send({ error: `Pokemon ${pokemonId} is already on your team.` });
            return;
        }
        if (hand.team.length >= MAX_TEAM_SIZE) {
            res.status(400).send({ error: `A team can have at most ${MAX_TEAM_SIZE} pokemon.` });
            return;
        }
        const pokemon = await findPokemonById(pokemonId, playerId);
        if (!pokemon) {
            res.status(404).send({ error: `Pokemon ${pokemonId} is not in your pokedex.` });
            return;
        }

        hand.team.push(toBattlePokemon(pokemon));
        touch(battle);
        res.status(201).send(toBattleView(battle, playerId));
    }, ['waiting']);

// DELETE /battle/:id/team/:pokemonId body = { playerId }
export const removeFromTeam = (req, res) =>
    withBattle(req, res, 'Error removing from team:', (battle, playerId, res) => {
        const hand = battle.players[playerId];
        const index = hand.team.findIndex((p) => p.id === Number(req.params.pokemonId));
        if (index === -1) {
            res.status(404).send({ error: `Pokemon ${req.params.pokemonId} is not on your team.` });
            return;
        }

        hand.team.splice(index, 1);
        touch(battle);
        res.status(200).send(toBattleView(battle, playerId));
    }, ['waiting']);

// POST /battle/:id/start body = { playerId }
// Either player can start once every player has a team. The computer's team is picked here.
export const startBattle = (req, res) =>
    withBattle(req, res, 'Error starting battle:', async (battle, playerId, res) => {
        const hands = Object.values(battle.players);
        const humans = hands.filter((hand) => !hand.isComputer);

        const emptyTeam = humans.find((hand) => hand.team.length === 0);
        if (emptyTeam) {
            res.status(400).send({ error: `${emptyTeam.playerId} has no pokemon on their team.` });
            return;
        }

        const computer = hands.find((hand) => hand.isComputer);
        if (computer) {
            // Same size as the player's team, without any species the player brought
            const [human] = humans;
            const taken = new Set(human.team.map((p) => p.id));
            computer.team = await buildComputerTeam(human.team.length, taken, averageLevel(human.team));
        }

        for (const hand of hands) {
            hand.activePokemonId = hand.team[0].id;
        }
        markFacing(battle);
        battle.status = 'active';
        touch(battle);
        res.status(200).send(toBattleView(battle, playerId));
    }, ['waiting']);

// GET /battle/:id?playerId=ash
// Shows the battle as that player sees it. Without playerId, every bench is hidden.
export const getBattleById = async (req, res) => {
    const battle = await getBattle(req.params.id);
    if (!battle) {
        res.status(404).send({ error: 'Battle not found.' });
        return;
    }
    res.status(200).send(toBattleView(battle, req.query.playerId));
}

// POST /battle/:id/leave body = { playerId }
// Before the battle starts this cancels it. After, the other player wins right away.
export const leaveBattle = (req, res) =>
    withBattle(req, res, 'Error leaving battle:', (battle, playerId, res) => {
        if (battle.status === 'waiting') {
            finishBattle(battle, null, 'cancelled');
        } else {
            logEvent(battle, playerId, 'forfeit', {});
            finishBattle(battle, getOpponentId(battle, playerId), 'forfeit');
        }
        res.status(200).send(toBattleView(battle, playerId));
    }, ['waiting', 'active']);

// POST /battle/:id/attack body = { playerId, moveId }
// The attacker is the player's active pokemon, the defender is the opponent's.
export const attackPokemon = (req, res) =>
    withBattle(req, res, 'Error attacking Pokemon:', async (battle, playerId, res) => {
        console.log('attacking pokemon with move: ', req.body.moveId)
        const { moveId } = req.body;
        if (!isValidMoveId(moveId)) {
            res.status(400).send({ error: 'moveId must be a move id or name, e.g. 52 or ember.' });
            return;
        }
        // Look the move up so an id or a name resolves to the same canonical name.
        const move = await getMove(moveId);
        const active = getActivePokemon(battle.players[playerId]);
        if (move.name === STRUGGLE) {
            if (!mustStruggle(active)) {
                res.status(400).send({ error: `${active.name} can only struggle once every move is out of PP.` });
                return;
            }
        } else if (!active.learnedMoves.some((m) => m.name === move.name)) {
            res.status(400).send({ error: `${active.name} does not know ${move.name}.` });
            return;
        } else if (!hasPpLeft(active, move.name)) {
            res.status(400).send({ error: `${move.name} has no PP left.` });
            return;
        }
        await submitAction(battle, playerId, { type: 'attack', moveId: move.name }, res);
    });

// POST /battle/:id/use-item body = { playerId, itemName, pokemonId? }
// pokemonId defaults to the active pokemon.
export const useItem = (req, res) =>
    withBattle(req, res, 'Error using item:', async (battle, playerId, res) => {
        const { itemName } = req.body;
        const hand = battle.players[playerId];
        const pokemonId = Number(req.body.pokemonId ?? hand.activePokemonId);

        const item = hand.items.find((i) => i.name === itemName);
        if (!item || item.quantity <= 0) {
            res.status(400).send({ error: `You have no ${itemName ?? 'item'} left.` });
            return;
        }
        const target = findTeamPokemon(hand, pokemonId);
        if (!target) {
            res.status(400).send({ error: `Pokemon ${pokemonId} is not on your team.` });
            return;
        }
        if (target.fainted) {
            res.status(400).send({ error: `${target.name} has fainted.` });
            return;
        }
        await submitAction(battle, playerId, { type: 'item', itemName, pokemonId }, res);
    });

// POST /battle/:id/replace-active body = { playerId, pokemonId }
// Replacing a fainted pokemon happens right away; otherwise it's this turn's action.
export const replaceActivePokemon = (req, res) =>
    withBattle(req, res, 'Error replacing active Pokemon:', async (battle, playerId, res) => {
        const hand = battle.players[playerId];
        const pokemonId = Number(req.body.pokemonId);
        const target = findTeamPokemon(hand, pokemonId);

        if (!target) {
            res.status(400).send({ error: `Pokemon ${req.body.pokemonId} is not on your team.` });
            return;
        }
        if (target.fainted) {
            res.status(400).send({ error: `${target.name} has fainted.` });
            return;
        }
        if (target.id === hand.activePokemonId) {
            res.status(400).send({ error: `${target.name} is already in battle.` });
            return;
        }

        if (hand.mustSwitch) {
            const event = switchActive(battle, playerId, pokemonId);
            hand.mustSwitch = false;
            touch(battle);
            res.status(200).send({ events: [event], battle: toBattleView(battle, playerId) });
            return;
        }
        await submitAction(battle, playerId, { type: 'switch', pokemonId }, res);
    });

// helpers

// Stands in for `res` while a battle is being changed. It records the reply so it
// can be sent once the battle is saved, rather than before.
const deferredReply = () => ({
    statusCode: 200,
    body: undefined,
    status(code) {
        this.statusCode = code;
        return this;
    },
    send(body) {
        this.body = body;
        return this;
    },
});

// Looks up the battle and player, rejects anything that can't act right now,
// then runs `handle` with the battle locked so actions are applied one at a time.
// `statuses` lists the battle statuses the action is allowed in.
// `handle(battle, playerId, res)` gets a deferred res: its reply is only sent after the
// battle is saved, so a client never hears about a change that wasn't stored.
const withBattle = async (req, res, logLabel, handle, statuses = ['active']) => {
    req.body ??= {};
    const { playerId } = req.body;

    if (!(await getBattle(req.params.id))) {
        res.status(404).send({ error: 'Battle not found.' });
        return;
    }
    if (!isValidPlayerId(playerId)) {
        res.status(400).send({ error: 'playerId must be a player id (a UUID).' });
        return;
    }

    const reply = deferredReply();
    try {
        await updateBattle(req.params.id, async (battle) => {
            const res = reply;
            if (!battle.players[playerId]) {
                res.status(403).send({ error: 'You are not in this battle.' });
                return;
            }
            if (battle.players[playerId].isComputer) {
                res.status(403).send({ error: 'The computer player makes its own moves.' });
                return;
            }
            if (!statuses.includes(battle.status)) {
                res.status(409).send({ error: statusErrors[battle.status] });
                return;
            }
            await handle(battle, playerId, res);
            // Inside the lock, so the xp is saved exactly once and before the battle is
            await saveBattleXp(battle);
        });
    } catch (error) {
        // Nothing recorded is sent: the change failed or wasn't saved
        sendError(res, error, logLabel);
        return;
    }
    res.status(reply.statusCode).send(reply.body);
};

const statusErrors = {
    waiting: 'This battle has not started yet.',
    active: 'This battle has already started.',
    finished: 'This battle is over.',
};

// Saves the player's action for this turn. Once both players have acted, the turn
// resolves and both players' results are returned.
const submitAction = async (battle, playerId, action, res) => {
    const opponentId = getOpponentId(battle, playerId);

    if (battle.players[playerId].mustSwitch) {
        res.status(409).send({ error: 'Replace your fainted Pokemon first.' });
        return;
    }
    if (battle.players[opponentId].mustSwitch) {
        res.status(409).send({ error: 'Waiting for your opponent to replace their fainted Pokemon.' });
        return;
    }
    if (battle.pendingActions[playerId]) {
        res.status(409).send({ error: 'You already chose an action this turn.' });
        return;
    }

    // The computer picks as soon as the player does, so there's no waiting
    const opponent = battle.players[opponentId];
    const opponentAction = opponent.isComputer ? chooseComputerAction(opponent) : battle.pendingActions[opponentId];

    if (!opponentAction) {
        battle.pendingActions[playerId] = action;
        touch(battle);
        res.status(202).send({ status: 'waiting-for-opponent', battle: toBattleView(battle, playerId) });
        return;
    }

    // Only saved once the turn resolves, so if PokeAPI fails the player can try again.
    const events = await resolveTurn(battle, { [opponentId]: opponentAction, [playerId]: action });
    res.status(200).send({ events, battle: toBattleView(battle, playerId) });
};

// Switches and items go first, then attacks by priority and speed, then status damage.
const resolveTurn = async (battle, actions) => {
    // Fetch every move before changing anything, so a PokeAPI error leaves the battle untouched.
    const moves = {};
    for (const [playerId, action] of Object.entries(actions)) {
        if (action.type === 'attack') {
            console.log('fetching move for player: ', playerId, 'moveId: ', action.moveId)
            const move = await getMove(action.moveId);
            const moveType = await getType(move.type.url);
            moves[playerId] = { move, damageRelations: moveType.damage_relations };
        }
    }

    const playerIds = Object.keys(actions);
    const events = [];

    for (const playerId of playerIds) {
        const action = actions[playerId];
        if (action.type === 'switch') events.push(switchActive(battle, playerId, action.pokemonId));
        if (action.type === 'item') events.push(applyItem(battle, playerId, action));
        if (action.type === 'pass') {
            events.push(logEvent(battle, playerId, 'pass', { message: `${playerId} had nothing to do.` }));
        }
    }

    const attackerIds = orderAttackers(battle, playerIds.filter((id) => actions[id].type === 'attack'), moves);
    for (const playerId of attackerIds) {
        if (battle.status === 'finished') break;
        const attacker = getActivePokemon(battle.players[playerId]);
        const defender = getActivePokemon(battle.players[getOpponentId(battle, playerId)]);
        // The faster pokemon knocked this one out before it could move
        if (attacker.fainted) {
            events.push(logEvent(battle, playerId, 'attack', {
                skipped: true,
                message: `${attacker.name} fainted before it could attack.`,
            }));
            continue;
        }
        // The faster pokemon fainted from its own recoil
        if (defender.fainted) {
            events.push(logEvent(battle, playerId, 'attack', {
                skipped: true,
                message: `${attacker.name}'s attack had no target.`,
            }));
            continue;
        }
        events.push(applyAttack(battle, playerId, moves[playerId]));
    }

    if (battle.status === 'active') applyResidualDamage(battle, events);
    clearTurnFlags(battle, actions, moves);

    // The computer replaces a fainted pokemon itself
    for (const hand of Object.values(battle.players)) {
        if (battle.status === 'active' && hand.isComputer && hand.mustSwitch) {
            const replacement = pickRandom(hand.team.filter((p) => !p.fainted), 1)[0];
            events.push(switchActive(battle, hand.playerId, replacement.id));
            hand.mustSwitch = false;
        }
    }

    battle.pendingActions = {};
    if (battle.status === 'active') battle.turn += 1;
    touch(battle);
    return events;
};

// For now the computer attacks with a random move that has PP left, and struggles once none do.
const chooseComputerAction = (hand) => {
    const active = getActivePokemon(hand);
    if (mustStruggle(active)) return { type: 'attack', moveId: STRUGGLE };
    const moveIds = active.learnedMoves.map((m) => m.name).filter((name) => hasPpLeft(active, name));
    if (moveIds.length === 0) return { type: 'pass' };
    return { type: 'attack', moveId: pickRandom(moveIds, 1)[0] };
};

// The computer's team matches the player's: same size, at their team's average level.
const averageLevel = (team) => clampLevel(team.reduce((sum, p) => sum + (p.level ?? STARTER_LEVEL), 0) / team.length);

// Picks `size` random pokemon (cached or from PokeAPI) at `level`, skipping ids in `taken`.
const buildComputerTeam = async (size, taken, level) => {
    const ids = pickRandom(COMPUTER_POKEMON_IDS.filter((id) => !taken.has(id)), size);
    const team = await Promise.all(ids.map((id) => getSpecies(id, level)));
    if (team.some((pokemon) => !pokemon)) {
        throw new HttpError(502, "Could not fetch the computer's team from the external Pokemon API.");
    }
    return team.map(toBattlePokemon);
};

// Picks `count` different items at random.
const pickRandom = (items, count) => {
    const pool = [...items];
    for (let i = 0; i < count && i < pool.length; i++) {
        const j = i + Math.floor(Math.random() * (pool.length - i));
        [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, count);
};

const applyAttack = (battle, playerId, { move, damageRelations }) => {
    const attacker = getActivePokemon(battle.players[playerId]);
    const defender = getActivePokemon(battle.players[getOpponentId(battle, playerId)]);

    // A move uses PP once it's tried, whether or not it hits
    if (move.name !== STRUGGLE) {
        attacker.pp ??= {};
        attacker.pp[move.name] = Math.max(0, (ppLeft(attacker, move.name) ?? move.pp ?? 1) - 1);
    }

    const report = resolveAttack(attacker, defender, move, damageRelations);
    // If recoil knocks out the attacker on the hit that wins, the attacker still wins
    settleFaints(battle, playerId);
    return logEvent(battle, playerId, 'attack', report);
};

// Burn and poison hurt each active pokemon at the end of the turn.
const applyResidualDamage = (battle, events) => {
    for (const hand of Object.values(battle.players)) {
        const pokemon = getActivePokemon(hand);
        if (!pokemon.status || pokemon.fainted) continue;

        const damage = takeDamage(pokemon, RESIDUAL[pokemon.status](pokemon.maxHp, pokemon.toxicCounter));
        if (pokemon.status === 'toxic') pokemon.toxicCounter += 1;

        let message = `${pokemon.name} ${statusMessages[pokemon.status].residual} and took ${damage} damage.`;
        if (pokemon.fainted) message += ` ${pokemon.name} fainted!`;
        events.push(logEvent(battle, hand.playerId, 'residual', {
            pokemonId: pokemon.id,
            status: pokemon.status,
            damage,
            currentHp: pokemon.currentHp,
            fainted: pokemon.fainted,
            message,
        }));
    }
    settleFaints(battle, null);
};

// Protect and endure only last one turn. The streak only keeps going for a pokemon
// that used one of them again this turn.
const clearTurnFlags = (battle, actions, moves) => {
    for (const [playerId, hand] of Object.entries(battle.players)) {
        const guarded = actions[playerId]?.type === 'attack' && isGuardMove(moves[playerId].move);
        for (const pokemon of hand.team) {
            pokemon.protected = false;
            pokemon.enduring = false;
            if (!guarded || pokemon.id !== hand.activePokemonId) pokemon.protectStreak = 0;
        }
    }
};

// Ends the battle once a side has no pokemon left, otherwise makes players replace fainted ones.
// `favoredId` wins if both sides run out at once, or no one does when it's null.
const settleFaints = (battle, favoredId) => {
    const hands = Object.values(battle.players);
    const wiped = hands.filter((hand) => hand.team.every((p) => p.fainted));
    if (wiped.length === 0) {
        for (const hand of hands) {
            if (getActivePokemon(hand).fainted) hand.mustSwitch = true;
        }
        return;
    }
    const survivors = hands.filter((hand) => !wiped.includes(hand));
    finishBattle(battle, survivors.length === 1 ? survivors[0].playerId : favoredId, 'fainted');
};

const applyItem = (battle, playerId, { itemName, pokemonId }) => {
    const hand = battle.players[playerId];
    const item = hand.items.find((i) => i.name === itemName);
    const target = findTeamPokemon(hand, pokemonId);

    // Healing can't go past max hp
    const healed = Math.min(itemHealing[itemName], target.maxHp - target.currentHp);
    target.currentHp += healed;
    item.quantity -= 1;

    return logEvent(battle, playerId, 'item', {
        itemName,
        pokemonId,
        healed,
        currentHp: target.currentHp,
        message: `${target.name} recovered ${healed} HP.`,
    });
};

const switchActive = (battle, playerId, pokemonId) => {
    const hand = battle.players[playerId];
    const from = hand.activePokemonId;
    hand.activePokemonId = pokemonId;
    markFacing(battle);
    return logEvent(battle, playerId, 'switch', {
        from,
        to: pokemonId,
        message: `${playerId} sent out ${findTeamPokemon(hand, pokemonId).name}.`,
    });
};

const finishBattle = (battle, winnerId, endReason) => {
    battle.status = 'finished';
    battle.winnerId = winnerId;
    battle.endReason = endReason;
    battle.pendingActions = {};
    battle.xpGains = endReason === 'cancelled' ? {} : earnedXp(battle);
    touch(battle);
};

// Records that the two active pokemon have faced each other.
const markFacing = (battle) => {
    const [first, second] = Object.values(battle.players).map(getActivePokemon);
    if (!first || !second) return;
    for (const [pokemon, foe] of [[first, second], [second, first]]) {
        pokemon.facedBy ??= [];
        if (!pokemon.facedBy.includes(foe.id)) pokemon.facedBy.push(foe.id);
    }
};

// Each fainted foe's xp is shared evenly by the pokemon that faced it and are still standing,
// win or lose, as in the games. The computer doesn't level up.
const earnedXp = (battle) => {
    const gains = {};
    for (const [playerId, hand] of Object.entries(battle.players)) {
        if (hand.isComputer) continue;
        const earned = new Map();
        for (const foe of battle.players[getOpponentId(battle, playerId)].team) {
            if (!foe.fainted) continue;
            const sharers = hand.team.filter((p) => !p.fainted && (foe.facedBy ?? []).includes(p.id));
            for (const pokemon of sharers) {
                earned.set(pokemon.id, (earned.get(pokemon.id) ?? 0) + Math.max(1, Math.floor(xpYield(foe) / sharers.length)));
            }
        }
        gains[playerId] = [...earned].map(([id, xp]) => gainXp(findTeamPokemon(hand, id), xp));
    }
    return gains;
};

// Saves the finished battle's xp to the players' pokedexes, once.
const saveBattleXp = async (battle) => {
    if (battle.status !== 'finished' || battle.xpSaved || !battle.xpGains) return;
    for (const [playerId, gains] of Object.entries(battle.xpGains)) {
        if (gains.length) await saveXpGains(playerId, gains);
    }
    battle.xpSaved = true;
};

const logEvent = (battle, playerId, action, details) => {
    const event = { turn: battle.turn, playerId, action, details };
    battle.log.push(event);
    return event;
};

const touch = (battle) => {
    battle.updatedAt = new Date().toISOString();
};

// What `viewerId` is allowed to see. Hides what the players picked this turn, and
// other players' benches and items until the battle is over, so the opponent can't peek.
const toBattleView = ({ pendingActions, xpSaved, ...battle }, viewerId) => ({
    ...battle,
    players: Object.fromEntries(
        Object.entries(battle.players).map(([playerId, hand]) => [
            playerId,
            toHandView(hand, playerId === viewerId || battle.status === 'finished'),
        ]),
    ),
    submitted: Object.keys(pendingActions),
});

// A hidden hand still shows the active pokemon and how many are left, like the games do.
// Items are left out entirely rather than sent as [], which would look like "no items".
const toHandView = ({ team, items, ...hand }, revealed) => ({
    ...hand,
    team: revealed ? team : team.filter((p) => p.id === hand.activePokemonId),
    ...(revealed && { items }),
    teamSize: team.length,
    remaining: team.filter((p) => !p.fainted).length,
});

const newHand = (playerId, items) => ({
    playerId,
    isComputer: false,
    team: [],
    activePokemonId: null,
    items,
    mustSwitch: false,
});

// A copy, so changing the pokedex mid-battle can't change the battle.
const toBattlePokemon = (pokemon) => {
    const level = pokemon.level ?? STARTER_LEVEL;
    const battleStats = toBattleStats(pokemon.stats, level);
    return {
        ...structuredClone(pokemon),
        level,
        facedBy: [],
        battleStats,
        maxHp: battleStats.hp,
        currentHp: battleStats.hp,
        fainted: false,
        status: null,
        toxicCounter: 0,
        sturdyUsed: false,
        protected: false,
        enduring: false,
        protectStreak: 0,
        pp: {},
    };
};

const isValidItem = (item) =>
    typeof item?.name === 'string' &&
    item.name in itemHealing &&
    Number.isInteger(item.quantity) &&
    item.quantity >= 0;

const getOpponentId = (battle, playerId) =>
    Object.keys(battle.players).find((id) => id !== playerId);

const findTeamPokemon = (hand, pokemonId) =>
    hand.team.find((p) => p.id === pokemonId);

const getActivePokemon = (hand) => findTeamPokemon(hand, hand.activePokemonId);

// Returns the attacking players' ids. Higher priority moves go first (protect is +4,
// quick attack +1), then the faster active pokemon.
const orderAttackers = (battle, playerIds, moves) => {
    if (playerIds.length < 2) return playerIds;
    const [first, second] = playerIds;
    const priorityGap = moves[first].move.priority - moves[second].move.priority;
    if (priorityGap !== 0) return priorityGap > 0 ? [first, second] : [second, first];

    const firstPokemon = getActivePokemon(battle.players[first]);
    const secondPokemon = getActivePokemon(battle.players[second]);
    return attacksFirst(firstPokemon, secondPokemon) === firstPokemon ? [first, second] : [second, first];
};

// // Saved moves look like { name, url: 'https://pokeapi.co/api/v2/move/52/' }
// const moveIdFromUrl = (url) => {
//     const match = /\/move\/(\d+)\/?$/.exec(url ?? '');
//     return match ? Number(match[1]) : null;
// };

// typeUrl comes from a move's type, e.g. https://pokeapi.co/api/v2/type/10/
const getType = async (typeUrl) => {
    const data = await fetchJson(typeUrl, 'Move type not found in the external API.');
    return { id: data.id, name: data.name, damage_relations: data.damage_relations };
};

const attacksFirst = (pokemon1, pokemon2) => {
    // Compare the speed stats of the two Pokémon and return the one with the higher speed.
    // A tie is a coin flip, so neither player always wins it.
    if (pokemon1.battleStats.speed === pokemon2.battleStats.speed) {
        return Math.random() < 0.5 ? pokemon1 : pokemon2;
    }
    return pokemon1.battleStats.speed > pokemon2.battleStats.speed ? pokemon1 : pokemon2;
};

const isGuardMove = (move) => PROTECT_MOVES.has(move.name) || ENDURE_MOVES.has(move.name);

// Lowers hp, never below 0, and marks the pokemon fainted at 0. Returns the damage actually taken.
const takeDamage = (pokemon, amount) => {
    const taken = Math.min(amount, pokemon.currentHp);
    pokemon.currentHp -= taken;
    if (pokemon.currentHp === 0) pokemon.fainted = true;
    return taken;
};

const effectivenessMessages = {
    quadruple: " It's super effective!",
    double: " It's super effective!",
    half: " It's not very effective.",
    quarter: " It's not very effective.",
    normal: '',
};

// Runs one attack, changes both pokemon, and reports every step. Checks happen in
// this order: protect/endure moves, accuracy, the target's protect, status moves,
// type immunity, then the hit with crit, endure, secondary status and recoil/drain.
const resolveAttack = (attacker, defender, move, damageRelations) => {
    const { multiplier, effectiveness } = getEffectiveness(defender, damageRelations);
    const report = {
        damageDealt: 0,
        outcome: null,
        doesDamage: false,
        message: `${attacker.name} used ${move.name}`,
        attacker: null,
        defender: null,
        move: {
            id: move.id,
            name: move.name,
            type: move.type.name,
            power: move.power,
            accuracy: move.accuracy,
            damageClass: move.damageClass,
            priority: move.priority,
        },
        accuracyCheck: { hitChance: null, roll: null, hit: true },
        effectiveness,
        typeMultiplier: multiplier,
        stab: hasStab(attacker, move),
        critical: false,
        damageRoll: null,
        endured: false,
        statusApplied: null,
        recoil: 0,
        drained: 0,
        crashDamage: 0,
    };

    // A missed, blocked or useless crash move hurts the attacker instead
    const crash = () => {
        if (!CRASH_MOVES.has(move.name)) return;
        report.crashDamage = takeDamage(attacker, Math.max(1, Math.floor(attacker.maxHp / 2)));
        report.message += ` ${attacker.name} kept going and crashed!`;
        if (attacker.fainted) report.message += ` ${attacker.name} fainted!`;
    };

    const finish = (outcome) => {
        report.outcome = outcome;
        report.doesDamage = report.damageDealt > 0;
        report.attacker = battlerSummary(attacker);
        report.defender = battlerSummary(defender);
        report.defenderFainted = defender.fainted;
        return report;
    };

    if (isGuardMove(move)) {
        if (attacker.protectStreak > 0 && Math.random() >= 1 / 3 ** attacker.protectStreak) {
            attacker.protectStreak = 0;
            report.message += ', but it failed.';
            return finish('failed');
        }
        attacker.protectStreak += 1;
        if (PROTECT_MOVES.has(move.name)) {
            attacker.protected = true;
            report.message += `. ${attacker.name} protected itself!`;
            return finish('protect');
        }
        attacker.enduring = true;
        report.message += `. ${attacker.name} braced itself!`;
        return finish('endure');
    }

    report.accuracyCheck = rollAccuracy(move);
    if (!report.accuracyCheck.hit) {
        report.message += ', but it missed.';
        crash();
        return finish('miss');
    }
    if (defender.protected) {
        report.message += `, but ${defender.name} protected itself.`;
        crash();
        return finish('protected');
    }

    if (isStatusMove(move)) {
        const status = moveStatus(move);
        if (!status || !canBeStatused(defender, status)) {
            report.message += '. But nothing happened.';
            return finish('failed');
        }
        applyStatus(defender, status);
        report.statusApplied = status;
        report.message += `. ${defender.name} ${statusMessages[status].applied}!`;
        return finish('status');
    }

    if (multiplier === 0) {
        report.message += `. It has no effect on ${defender.name}.`;
        crash();
        return finish('no-effect');
    }

    report.critical = rollCritical(move.meta?.critRate);
    report.damageRoll = rollDamage();
    const damage = calculateDamage({
        attacker,
        defender,
        move,
        multiplier,
        critical: report.critical,
        roll: report.damageRoll,
    });

    // Endure, or the first knockout hit taken at full hp, leaves the defender at 1 HP
    let dealt = damage;
    if (damage >= defender.currentHp) {
        const sturdy = defender.currentHp === defender.maxHp && !defender.sturdyUsed;
        if (defender.enduring || sturdy) {
            if (!defender.enduring) defender.sturdyUsed = true;
            dealt = defender.currentHp - 1;
            report.endured = true;
        }
    }
    report.damageDealt = takeDamage(defender, dealt);

    report.message += `.${report.critical ? ' A critical hit!' : ''}${effectivenessMessages[effectiveness]}`;
    report.message += ` ${defender.name} took ${report.damageDealt} damage.`;
    if (report.endured) report.message += ` ${defender.name} endured the hit!`;
    if (defender.fainted) report.message += ` ${defender.name} fainted!`;

    // Some damaging moves have a chance to burn or poison, e.g. ember's 10%
    const status = moveStatus(move);
    if (!defender.fainted && status && move.meta.ailmentChance > 0 && canBeStatused(defender, status)
        && rollChance(move.meta.ailmentChance)) {
        applyStatus(defender, status);
        report.statusApplied = status;
        report.message += ` ${defender.name} ${statusMessages[status].applied}!`;
    }

    // Negative drain is recoil, a share of the damage dealt
    const drain = move.meta?.drain ?? 0;
    if (drain < 0 && report.damageDealt > 0) {
        report.recoil = takeDamage(attacker, Math.max(1, Math.floor((report.damageDealt * -drain) / 100)));
        report.message += ` ${attacker.name} is hit with recoil!`;
        if (attacker.fainted) report.message += ` ${attacker.name} fainted!`;
    } else if (drain > 0 && report.damageDealt > 0) {
        const heal = Math.max(1, Math.floor((report.damageDealt * drain) / 100));
        report.drained = Math.min(heal, attacker.maxHp - attacker.currentHp);
        attacker.currentHp += report.drained;
        if (report.drained > 0) report.message += ` ${defender.name} had its energy drained!`;
    }

    return finish('hit');
};

const applyStatus = (pokemon, status) => {
    pokemon.status = status;
    if (status === 'toxic') pokemon.toxicCounter = 1;
};

const battlerSummary = (pokemon) => ({
    id: pokemon.id,
    name: pokemon.name,
    types: pokemon.types.map((t) => t.name),
    currentHp: pokemon.currentHp,
    maxHp: pokemon.maxHp,
    status: pokemon.status,
});