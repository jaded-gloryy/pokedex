import { randomUUID } from 'node:crypto';
import {
    isValidPokemonId,
    isValidMoveId,
    isValidPlayerId,
    sendError
 } from './validation.js';
import { fetchJson, getMove, rollAccuracy, getEffectiveness } from './moveController.js';
import { findPokemonById } from '../store.js';
import { getBattle, saveBattle, updateBattle } from '../battleStore.js';

// battle = {
//     id: String,
//     status: 'active' | 'finished',
//     turn: Number,
//     players: { [playerId]: hand },
//     pendingActions: { [playerId]: action },   cleared once both players have acted
//     winnerId: String | null,
//     endReason: 'fainted' | 'forfeit' | null,
//     log: [{ turn, playerId, action, details }],
//     createdAt: String,
//     updatedAt: String
// }

// hand = {
//     playerId: String,
//     team: [battlePokemon],
//     activePokemonId: Number,   species id, unique within one team
//     items: [{ name, quantity }],
//     mustSwitch: Boolean        true after the active pokemon faints
// }

// battlePokemon = pokedex pokemon + {
//     currentHp: Number,         starts at stats.hp and survives switching out
//     fainted: Boolean
// }

// action = { type: 'attack', moveId } | { type: 'switch', pokemonId } | { type: 'item', itemName, pokemonId }

// How much each item heals. Placeholder until items are fleshed out.
const itemHealing = {
    potion: 20,
    'super-potion': 50,
};

// POST /battle body = {
//     playerIds: [String, String],
//     teams: { [playerId]: [pokemonId, ...] },   every pokemon must be in the pokedex
//     items: { [playerId]: [{ name, quantity }] } optional
// }
export const startBattle = async (req, res) => {
    const { playerIds, teams, items = {} } = req.body ?? {};

    if (!Array.isArray(playerIds) || playerIds.length !== 2 || !playerIds.every(isValidPlayerId)) {
        res.status(400).send({ error: 'playerIds must be an array of two player id strings.' });
        return;
    }
    if (playerIds[0] === playerIds[1]) {
        res.status(400).send({ error: 'A player cannot battle themselves.' });
        return;
    }

    try {
        const players = {};
        for (const playerId of playerIds) {
            const teamIds = teams?.[playerId];
            if (!Array.isArray(teamIds) || teamIds.length === 0 || !teamIds.every(isValidPokemonId)) {
                res.status(400).send({ error: `teams.${playerId} must be a non-empty array of pokemon ids between 0 and 150.` });
                return;
            }
            if (new Set(teamIds.map(Number)).size !== teamIds.length) {
                res.status(400).send({ error: `teams.${playerId} cannot have the same pokemon twice.` });
                return;
            }
            const playerItems = items[playerId] ?? [];
            if (!Array.isArray(playerItems) || !playerItems.every(isValidItem)) {
                res.status(400).send({ error: `items.${playerId} must be an array of { name, quantity } for known items.` });
                return;
            }

            const team = [];
            for (const id of teamIds) {
                const pokemon = await findPokemonById(id);
                if (!pokemon) {
                    res.status(404).send({ error: `Pokemon ${id} is not in your pokedex.` });
                    return;
                }
                team.push(toBattlePokemon(pokemon));
            }

            players[playerId] = {
                playerId,
                team,
                activePokemonId: team[0].id,
                items: playerItems.map(({ name, quantity }) => ({ name, quantity })),
                mustSwitch: false,
            };
        }

        const now = new Date().toISOString();
        const battle = {
            id: randomUUID(),
            status: 'active',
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
    } catch (error) {
        sendError(res, error, 'Error starting battle:');
    }
}

//get battle by id
export const getBattleById = (req, res) => {
    const battle = getBattle(req.params.id);
    if (!battle) {
        res.status(404).send({ error: 'Battle not found.' });
        return;
    }
    res.status(200).send(toBattleView(battle));
}

// POST /battle/:id/leave body = { playerId }. The other player wins right away.
export const leaveBattle = (req, res) =>
    withdrawBattle(req, res, 'Error leaving battle:', (battle, playerId) => {
        const opponentId = getOpponentId(battle, playerId);
        battle.log.push({ turn: battle.turn, playerId, action: 'forfeit', details: {} });
        finishBattle(battle, opponentId, 'forfeit');
        res.status(200).send(toBattleView(battle));
    });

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
            res.status(200).send({ events: [event], battle: toBattleView(battle) });
            return;
        }
        await submitAction(battle, playerId, { type: 'switch', pokemonId }, res);
    });

// helpers

// Looks up the battle and player, rejects anything that can't act right now,
// then runs `handle` with the battle locked so actions are applied one at a time.
const withdrawBattle = async (req, res, logLabel, handle) => {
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
            if (battle.status === 'finished') {
                res.status(409).send({ error: 'This battle is over.' });
                return;
            }
            await handle(battle, playerId);
        });
    } catch (error) {
        sendError(res, error, logLabel);
    }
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

    if (!battle.pendingActions[opponentId]) {
        battle.pendingActions[playerId] = action;
        touch(battle);
        res.status(202).send({ status: 'waiting-for-opponent', battle: toBattleView(battle) });
        return;
    }

    // Only saved once the turn resolves, so if PokeAPI fails the player can try again.
    const events = await resolveTurn(battle, { ...battle.pendingActions, [playerId]: action });
    res.status(200).send({ events, battle: toBattleView(battle) });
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

    battle.pendingActions = {};
    if (battle.status === 'active') battle.turn += 1;
    touch(battle);
    return events;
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

// Hides what the players picked this turn, so the opponent can't peek.
const toBattleView = ({ pendingActions, ...battle }) => ({
    ...battle,
    submitted: Object.keys(pendingActions),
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