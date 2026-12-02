import { 
    HttpError,
    isValidMoveId, 
    sendError
 } from './validation.js';


const moveBaseUrl = 'https://pokeapi.co/api/v2/move/';

// const moveData = {
//   id: Number,
//   name: String,
//   accuracy: Number,
//   power: Number,
//   pp: Number,
//   type: Object,
//   target: String
// }

// const typeData = {
//   id: Number,
//   name: String,
//   damage_relations: Object
// }

// pokemonData = {
//     id: Number,
//     name: String,
//     imageUrl: String,
//     types: Array,
//     stats: {},
//     moves: Array
// }

// Example of stats object:
// stats": {
// "hp": 60,
// "attack": 48,
// "defense": 45,
// "specialAttack": 43,
// "specialDefense": 90,
// "speed": 42
// }

// const damage_relations < will be an object with keys: double_damage_from, double_damage_to, half_damage_from, half_damage_to, no_damage_from, no_damage_to. Each key will have an array of type objects with name and url properties.
// for 'half_damage_to' and 'double_damage_to' keys, search for the type we're battling. if found, return the amt of damage dealt. else damage = 0.

export const fetchJson = async (url, notFoundMessage) => {
    const response = await fetch(url);
    if (!response.ok) {
        throw response.status === 404
            ? new HttpError(404, notFoundMessage)
            : new HttpError(502, 'The external Pokemon API returned an error.');
    }
    return response.json();
};

// Move data never changes, so each move is fetched once and kept under both its id and name.
// Holds the pending promise too, so requests for the same move at the same time share one fetch.
const moveCache = new Map();

// PokeAPI serves a move at the same URL by id or by name, e.g. /move/52 or /move/ember
export const getMove = (idOrName) => {
    const key = String(idOrName);
    if (!moveCache.has(key)) {
        const pending = fetchMove(key).then((move) => {
            moveCache.set(String(move.id), pending);
            moveCache.set(move.name, pending);
            return move;
        });
        // Don't keep failures, so a 404 or a PokeAPI outage can be retried
        pending.catch(() => moveCache.delete(key));
        moveCache.set(key, pending);
    }
    return moveCache.get(key);
};

const fetchMove = async (idOrName) => {
    console.log('fetching move from pokeapi: ', `${moveBaseUrl}${encodeURIComponent(idOrName)}`)
    const data = await fetchJson(`${moveBaseUrl}${encodeURIComponent(idOrName)}`, 'Move not found in the external API.');
    return {
        id: data.id,
        name: data.name,
        accuracy: data.accuracy,
        power: data.power,
        pp: data.pp,
        target: data.target?.name,
        type: { name: data.type?.name, url: data.type?.url },
        damageClass: data.damage_class?.name ?? null,
        priority: data.priority ?? 0,
        meta: {
            // PokeAPI says 'none' for moves without one
            ailment: [undefined, 'none'].includes(data.meta?.ailment?.name) ? null : data.meta.ailment.name,
            ailmentChance: data.meta?.ailment_chance ?? 0,
            critRate: data.meta?.crit_rate ?? 0,
            drain: data.meta?.drain ?? 0,
            healing: data.meta?.healing ?? 0,
        },
    };
};

// get move by id
export const fetchMoveFromPokeAPI = async (req, res) => {
    console.log('fetching move by id: ', req.params.id)
    const id = req.params.id;
    try {
        if (!isValidMoveId(id)) {
            res.status(400).send({ error: 'Invalid move ID. Use a positive whole number, e.g. /moves/52, or a move name with hyphens, e.g. /moves/razor-wind.' });
            return;
        }
        const move = await getMove(id);
        res.status(200).send(move);
    } catch (error) {
        sendError(res, error, 'Error fetching move data:');
    }
}

// learn new move


// The move hits based on its accuracy. Moves with null accuracy never miss.
export const rollAccuracy = (move) => {
    if (move.accuracy == null) {
        return { hitChance: null, roll: null, hit: true };
    }
    const roll = Math.round(Math.random() * 100 * 100) / 100; // 0-100, two decimals
    return { hitChance: move.accuracy, roll, hit: roll <= move.accuracy };
};

const effectivenessByMultiplier = {
    0: 'none',
    0.25: 'quarter',
    0.5: 'half',
    1: 'normal',
    2: 'double',
    4: 'quadruple',
};

// How the move's type matches up against every one of the defender's types.
export const getEffectiveness = (defendingPokemon, damageRelations) => {
    const hitsType = (key, type) => (damageRelations[key] ?? []).some((t) => t.name === type.name);

    const multiplier = defendingPokemon.types.reduce((total, type) => {
        if (hitsType('no_damage_to', type)) return 0;
        if (hitsType('half_damage_to', type)) return total * 0.5;
        if (hitsType('double_damage_to', type)) return total * 2;
        return total;
    }, 1);
    return { multiplier, effectiveness: effectivenessByMultiplier[multiplier] };
};


// Helper functions
// const updateHp = (hp, damage) => {
//     // Update the HP of the defending Pokémon after taking damage
//     hp -= damage;
//     if (hp < 0) {
//         hp = 0;
//     }
//     return hp;
// };
