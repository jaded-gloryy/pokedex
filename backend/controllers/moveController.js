import { 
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

// Full report of one attack, returned by POST /moves/attack
const damageSummary = {
    damageDealt: Number,          // damage actually dealt, never below 0
    damageType: String,           // 'miss' | 'none' | 'half' | 'double' | 'normal' (kept for older clients)
    outcome: String,              // 'miss' | 'blocked' | 'no-effect' | 'hit'
    doesDamage: Boolean,          // true when damageDealt > 0
    message: String,              // e.g. "charmander used ember. It's super effective! bulbasaur took 55 damage."
    attacker: Object,             // { id, name, types, attack }
    defender: Object,             // { id, name, types, defense }
    move: Object,                 // { id, name, type, power, accuracy }
    accuracyCheck: Object,        // { needed, roll, hit } roll is null for moves that never miss
    attackBeatsDefense: Boolean,  // damage only gets through when attack > defense
    effectiveness: String,        // 'none' | 'half' | 'double' | 'normal', against the defender's first type
    effectivenessAgainst: String, // the defender type used for effectiveness
    rawDamage: Number,            // formula result before clamping, null if the attack never landed
}

// POST /moves/attack body = {
//     attackingPokemonId: Number,   must be in the pokedex
//     defendingPokemonId: Number,   must be in the pokedex
//     moveId: Number                id of a move the attacker knows, e.g. 52 for ember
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

// Error carrying the HTTP status the route should respond with.
class HttpError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

const fetchJson = async (url, notFoundMessage) => {
    const response = await fetch(url);
    if (!response.ok) {
        throw response.status === 404
            ? new HttpError(404, notFoundMessage)
            : new HttpError(502, 'The external Pokemon API returned an error.');
    }
    return response.json();
};

// PokeAPI serves a move at the same URL by id or by name, e.g. /move/52 or /move/ember
const getMove = async (idOrName) => {
    console.log('fetching move from pokeapi: ', `${moveBaseUrl}${encodeURIComponent(idOrName)}`)
    const data = await fetchJson(`${moveBaseUrl}${encodeURIComponent(idOrName)}`, 'Move not found in the external API.');
    return {
        id: data.id,
        name: data.name,
        accuracy: data.accuracy,
        power: data.power,
        pp: data.pp,
        target: data.target?.name,
        type: { name: data.type?.name, url: data.type?.url }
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
const rollAccuracy = (move) => {
    if (move.accuracy == null) {
        return { needed: null, roll: null, hit: true };
    }
    const roll = Math.round(Math.random() * 100 * 100) / 100; // 0-100, two decimals
    return { needed: move.accuracy, roll, hit: roll <= move.accuracy };
};

// How the move's type matches up against the defender's first type.
const getEffectiveness = (defendingPokemon, damageRelations) => {
    const against = defendingPokemon.types[0].name;
    const hitsType = (key) => (damageRelations[key] ?? []).some((type) => type.name === against);

    if (hitsType('no_damage_to')) return { effectiveness: 'none', against };
    if (hitsType('half_damage_to')) return { effectiveness: 'half', against };
    if (hitsType('double_damage_to')) return { effectiveness: 'double', against };
    return { effectiveness: 'normal', against };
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
