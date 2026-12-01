import { randomUUID } from 'node:crypto';
import {
    HttpError,
    isValidPokemonId,
    isValidMoveId,
    isValidPlayerId,
    sendError
 } from './validation.js';
import { fetchJson, getMove, rollAccuracy, getEffectiveness } from './moveController.js';
import { fetchPokemonDataExternal } from './pokemonController.js';
import { findPokemonById } from '../store.js';
import { getBattle, saveBattle, updateBattle } from '../battleStore.js';

// battle = {
//     id: String,
//     status: 'waiting' | 'active' | 'finished',   'waiting' while teams are picked
//     turn: Number,
//     players: { [playerId]: hand },
//     pendingActions: { [playerId]: action },   cleared once both players have acted
//     winnerId: String | null,
//     endReason: 'fainted' | 'forfeit' | 'cancelled' | null,
//     log: [{ turn, playerId, action, details }],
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
//     currentHp: Number,         starts at stats.hp and survives switching out
//     fainted: Boolean
// }

// action = { type: 'attack', moveId } | { type: 'switch', pokemonId } | { type: 'item', itemName, pokemonId }
//        | { type: 'pass' }   only the computer, when its pokemon knows no moves

// How much each item heals. Placeholder until items are fleshed out.
const itemHealing = {
    potion: 20,
    'super-potion': 50,
};

const MAX_TEAM_SIZE = 6;
const COMPUTER_ID = 'computer';
// Pokemon ids the computer can pick from. Matches the range isValidPokemonId accepts.
const COMPUTER_POKEMON_IDS = Array.from({ length: 150 }, (_, i) => i + 1);

// POST /battle body = {
//     playerIds: [String, String]    or [String] with opponent: 'computer'
//     opponent: 'computer'           optional
//     items: { [playerId]: [{ name, quantity }] } optional
// }
// Starts in 'waiting' with empty teams. Fill them with POST /battle/:id/team.
export const createBattle = (req, res) => {
    const { playerIds, opponent, items = {} } = req.body ?? {};
    const vsComputer = opponent === COMPUTER_ID;

    if (opponent !== undefined && !vsComputer) {
        res.status(400).send({ error: "opponent must be 'computer' or left out." });
        return;
    }
    const playerCount = vsComputer ? 1 : 2;
    if (!Array.isArray(playerIds) || playerIds.length !== playerCount || !playerIds.every(isValidPlayerId)) {
        res.status(400).send({
            error: vsComputer
                ? 'playerIds must be an array with one player id string when playing the computer.'
                : 'playerIds must be an array of two player id strings.',
        });
        return;
    }
    if (playerIds[0] === playerIds[1]) {
        res.status(400).send({ error: 'A player cannot battle themselves.' });
        return;
    }
    if (vsComputer && playerIds[0] === COMPUTER_ID) {
        res.status(400).send({ error: `'${COMPUTER_ID}' is reserved for the computer player.` });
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
    saveBattle(battle);
    res.status(201).send(toBattleView(battle));
}

// POST /battle/:id/team body = { playerId, pokemonId }
// Adds a pokemon from the pokedex to the player's team before the battle starts.
export const addToTeam = (req, res) =>
    withdrawBattle(req, res, 'Error adding to team:', async (battle, playerId) => {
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
        const pokemon = await findPokemonById(pokemonId);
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
    withdrawBattle(req, res, 'Error removing from team:', (battle, playerId) => {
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
    withdrawBattle(req, res, 'Error starting battle:', async (battle, playerId) => {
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
            computer.team = await buildComputerTeam(human.team.length, taken);
        }

        for (const hand of hands) {
            hand.activePokemonId = hand.team[0].id;
        }
        battle.status = 'active';
        touch(battle);
        res.status(200).send(toBattleView(battle, playerId));
    }, ['waiting']);

// GET /battle/:id?playerId=ash
// Shows the battle as that player sees it. Without playerId, every bench is hidden.
export const getBattleById = (req, res) => {
    const battle = getBattle(req.params.id);
    if (!battle) {
        res.status(404).send({ error: 'Battle not found.' });
        return;
    }
    res.status(200).send(toBattleView(battle, req.query.playerId));
}

// POST /battle/:id/leave body = { playerId }
// Before the battle starts this cancels it. After, the other player wins right away.
export const leaveBattle = (req, res) =>
    withdrawBattle(req, res, 'Error leaving battle:', (battle, playerId) => {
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
    withdrawBattle(req, res, 'Error attacking Pokemon:', async (battle, playerId) => {
        const { moveId } = req.body;
        if (!isValidMoveId(moveId)) {
            res.status(400).send({ error: 'moveId must be a positive whole number, e.g. 52 for ember.' });
            return;
        }
        const active = getActivePokemon(battle.players[playerId]);
        if (!active.moves.some((m) => moveIdFromUrl(m.url) === Number(moveId))) {
            res.status(400).send({ error: `${active.name} does not know move ${moveId}.` });
            return;
        }
        await submitAction(battle, playerId, { type: 'attack', moveId: Number(moveId) }, res);
    });

// POST /battle/:id/use-item body = { playerId, itemName, pokemonId? }
// pokemonId defaults to the active pokemon.
export const useItem = (req, res) =>
    withdrawBattle(req, res, 'Error using item:', async (battle, playerId) => {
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
    withdrawBattle(req, res, 'Error replacing active Pokemon:', async (battle, playerId) => {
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

// Looks up the battle and player, rejects anything that can't act right now,
// then runs `handle` with the battle locked so actions are applied one at a time.
// `statuses` lists the battle statuses the action is allowed in.
const withdrawBattle = async (req, res, logLabel, handle, statuses = ['active']) => {
    req.body ??= {};
    const { playerId } = req.body;

    if (!getBattle(req.params.id)) {
        res.status(404).send({ error: 'Battle not found.' });
        return;
    }
    if (!isValidPlayerId(playerId)) {
        res.status(400).send({ error: 'playerId must be a non-empty string.' });
        return;
    }

    try {
        await updateBattle(req.params.id, async (battle) => {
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
            await handle(battle, playerId);
        });
    } catch (error) {
        sendError(res, error, logLabel);
    }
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

// Switches and items go first, then attacks in speed order.
const resolveTurn = async (battle, actions) => {
    // Fetch every move before changing anything, so a PokeAPI error leaves the battle untouched.
    const moves = {};
    for (const [playerId, action] of Object.entries(actions)) {
        if (action.type === 'attack') {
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

    const attackerIds = orderBySpeed(battle, playerIds.filter((id) => actions[id].type === 'attack'));
    for (const playerId of attackerIds) {
        if (battle.status === 'finished') break;
        const attacker = getActivePokemon(battle.players[playerId]);
        // The faster pokemon knocked this one out before it could move
        if (attacker.fainted) {
            events.push(logEvent(battle, playerId, 'attack', {
                skipped: true,
                message: `${attacker.name} fainted before it could attack.`,
            }));
            continue;
        }
        events.push(applyAttack(battle, playerId, moves[playerId]));
    }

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

// For now the computer always attacks with a random move its active pokemon knows.
const chooseComputerAction = (hand) => {
    const moveIds = getActivePokemon(hand).moves.map((m) => moveIdFromUrl(m.url)).filter(Boolean);
    if (moveIds.length === 0) return { type: 'pass' };
    return { type: 'attack', moveId: pickRandom(moveIds, 1)[0] };
};

// Fetches `size` random pokemon from PokeAPI, skipping ids in `taken`.
const buildComputerTeam = async (size, taken) => {
    const ids = pickRandom(COMPUTER_POKEMON_IDS.filter((id) => !taken.has(id)), size);
    const team = await Promise.all(ids.map(fetchPokemonDataExternal));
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
    const opponentId = getOpponentId(battle, playerId);
    const opponent = battle.players[opponentId];
    const attacker = getActivePokemon(battle.players[playerId]);
    const defender = getActivePokemon(opponent);

    const report = buildAttackReport(attacker, defender, move, damageRelations);
    defender.currentHp = Math.max(0, defender.currentHp - report.damageDealt);
    report.defender.currentHp = defender.currentHp;

    if (defender.currentHp === 0) {
        defender.fainted = true;
        report.message += ` ${defender.name} fainted!`;
        if (opponent.team.every((p) => p.fainted)) {
            finishBattle(battle, playerId, 'fainted');
        } else {
            opponent.mustSwitch = true;
        }
    }
    report.defenderFainted = defender.fainted;
    return logEvent(battle, playerId, 'attack', report);
};

const applyItem = (battle, playerId, { itemName, pokemonId }) => {
    const hand = battle.players[playerId];
    const item = hand.items.find((i) => i.name === itemName);
    const target = findTeamPokemon(hand, pokemonId);

    // Healing can't go past max hp
    const healed = Math.min(itemHealing[itemName], target.stats.hp - target.currentHp);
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
    touch(battle);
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
const toBattleView = ({ pendingActions, ...battle }, viewerId) => ({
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
const toBattlePokemon = (pokemon) => ({
    ...structuredClone(pokemon),
    currentHp: pokemon.stats.hp,
    fainted: false,
});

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

// Returns the attacking players' ids, fastest active pokemon first.
const orderBySpeed = (battle, playerIds) => {
    if (playerIds.length < 2) return playerIds;
    const [first, second] = playerIds;
    const firstPokemon = getActivePokemon(battle.players[first]);
    const secondPokemon = getActivePokemon(battle.players[second]);
    return attacksFirst(firstPokemon, secondPokemon) === firstPokemon ? [first, second] : [second, first];
};

// Saved moves look like { name, url: 'https://pokeapi.co/api/v2/move/52/' }
const moveIdFromUrl = (url) => {
    const match = /\/move\/(\d+)\/?$/.exec(url ?? '');
    return match ? Number(match[1]) : null;
};

// typeUrl comes from a move's type, e.g. https://pokeapi.co/api/v2/type/10/
const getType = async (typeUrl) => {
    const data = await fetchJson(typeUrl, 'Move type not found in the external API.');
    return { id: data.id, name: data.name, damage_relations: data.damage_relations };
};

const attacksFirst = (pokemon1, pokemon2) => {
    // Compare the speed stats of the two Pokémon and return the one with the higher speed.
    // A tie is a coin flip, so neither player always wins it.
    if (pokemon1.stats.speed === pokemon2.stats.speed) {
        return Math.random() < 0.5 ? pokemon1 : pokemon2;
    }
    return pokemon1.stats.speed > pokemon2.stats.speed ? pokemon1 : pokemon2;
};

const calculateRawDamage = (attack, defense, effectiveness) => {
    switch (effectiveness) {
        case 'none': return 0;
        case 'half': return Math.floor(attack / 2) - defense;
        case 'double': return Math.floor(attack * 2) - defense;
        default: return attack - defense;
    }
};

const effectivenessMessages = {
    double: " It's super effective!",
    half: " It's not very effective.",
    normal: '',
};

// Runs one attack and reports every step: accuracy roll, attack vs defense,
// type effectiveness and the damage formula.
const buildAttackReport = (attackingPokemon, defendingPokemon, move, damageRelations) => {
    const { attack } = attackingPokemon.stats;
    const { defense } = defendingPokemon.stats;

    const accuracyCheck = rollAccuracy(move);
    const attackBeatsDefense = attack > defense;
    const { effectiveness, against } = getEffectiveness(defendingPokemon, damageRelations);

    // Damage is only calculated when the move lands and gets past defense
    const landed = accuracyCheck.hit && attackBeatsDefense;
    const rawDamage = landed ? calculateRawDamage(attack, defense, effectiveness) : null;
    // Damage can't heal the defender, so never go below 0.
    const damageDealt = landed ? Math.max(0, rawDamage) : 0;

    let outcome;
    let message = `${attackingPokemon.name} used ${move.name}`;
    if (!accuracyCheck.hit) {
        outcome = 'miss';
        message += ', but it missed.';
    } else if (!attackBeatsDefense) {
        outcome = 'blocked';
        message += `, but ${defendingPokemon.name}'s defense was too high.`;
    } else if (effectiveness === 'none') {
        outcome = 'no-effect';
        message += `. It has no effect on ${defendingPokemon.name}.`;
    } else {
        outcome = 'hit';
        message += `.${effectivenessMessages[effectiveness]} ${defendingPokemon.name} took ${damageDealt} damage.`;
    }

    return {
        damageDealt,
        // Older clients read damageType: 'miss' whenever the attack didn't land
        damageType: landed ? effectiveness : 'miss',
        outcome,
        doesDamage: damageDealt > 0,
        message,
        attacker: {
            id: attackingPokemon.id,
            name: attackingPokemon.name,
            types: attackingPokemon.types.map((t) => t.name),
            attack,
        },
        defender: {
            id: defendingPokemon.id,
            name: defendingPokemon.name,
            types: defendingPokemon.types.map((t) => t.name),
            defense,
        },
        move: {
            id: move.id,
            name: move.name,
            type: move.type.name,
            power: move.power,
            accuracy: move.accuracy,
        },
        accuracyCheck,
        attackBeatsDefense,
        effectiveness,
        effectivenessAgainst: against,
        rawDamage,
    };
};