import { 
    HttpError,
    isValidMoveId, 
    sendError
 } from './validation.js';


const moveBaseUrl = 'https://pokeapi.co/api/v2/move/';

const moveData = {
  id: Number,
  name: String,
  accuracy: Number,
  power: Number,
  pp: Number,
  type: Object,
  target: String
}

const typeData = {
  id: Number,
  name: String,
  damage_relations: Object
}

// Full report of one attack, the `details` of a battle 'attack' event
const damageSummary = {
    damageDealt: Number,          // damage actually taken by the defender, never below 0
    outcome: String,              // 'hit' | 'miss' | 'no-effect' | 'protected' | 'protect' | 'endure' | 'status' | 'failed'
    doesDamage: Boolean,          // true when damageDealt > 0
    message: String,              // e.g. "charmander used ember. It's super effective! bulbasaur took 55 damage."
    attacker: Object,             // { id, name, types, currentHp }
    defender: Object,             // { id, name, types, currentHp }
    move: Object,                 // { id, name, type, power, accuracy, damageClass, priority }
    accuracyCheck: Object,        // { hitChance, roll, hit } hits when roll <= hitChance; both null for moves that never miss
    effectiveness: String,        // 'none' | 'quarter' | 'half' | 'normal' | 'double' | 'quadruple'
    typeMultiplier: Number,       // 0, 0.25, 0.5, 1, 2 or 4, across every defender type
    stab: Boolean,                // the move shares a type with the attacker, 1.5x
    critical: Boolean,            // 1.5x
    damageRoll: Number,           // random 0.85-1.00 factor, null when no damage was calculated
    endured: Boolean,             // the defender was left at 1 HP instead of fainting
    statusApplied: String,        // 'burn' | 'poison' | 'toxic' | null
    recoil: Number,               // damage the attacker took from its own move
    drained: Number,              // hp the attacker recovered from the damage dealt
    crashDamage: Number,          // damage the attacker took for missing a crash move
}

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

// PokeAPI serves a move at the same URL by id or by name, e.g. /move/52 or /move/ember
export const getMove = async (idOrName) => {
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
            res.status(400).send({ error: 'Invalid move ID. Use a positive whole number, e.g. /moves/52.' });
            return;
        }
        const move = await getMove(id);
        res.status(200).send(move);
    } catch (error) {
        sendError(res, error, 'Error fetching move data:');
    }
}

// get move by name: GET /moves?name=ember
export const fetchMoveFromPokeAPIByName = async (req, res) => {
    const name = req.query.name;
    try {
        // typeof check also rejects ?name=a&name=b, which Express parses as an array
        if (typeof name !== 'string' || name.trim() === '') {
            res.status(400).send({ error: 'Invalid move name. Use a query like /moves?name=ember.' });
            return;
        }
        // PokeAPI move names are lowercase, e.g. fire-blast
        const move = await getMove(name.trim().toLowerCase());
        res.status(200).send(move);
    } catch (error) {
        sendError(res, error, 'Error fetching move data:');
    }
}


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
