import { isValidPokemonId } from './validation.js';
import { findPokemonById } from '../store.js';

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

// Move ids are positive whole numbers, e.g. 52 for ember. Accepts 52 or "52".
const isValidMoveId = (id) =>
    (typeof id === 'number' || typeof id === 'string') && /^[1-9]\d*$/.test(String(id));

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

const sendError = (res, error, logLabel) => {
    if (error instanceof HttpError) {
        res.status(error.status).send({ error: error.message });
        return;
    }
    console.error(logLabel, error);
    res.status(500).send({ error: 'Internal server error' });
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

// attack pokemon
export const attackPokemon = async (req, res) => {
    const { attackingPokemonId, defendingPokemonId, moveId } = req.body ?? {};

    if (!isValidPokemonId(attackingPokemonId) || !isValidPokemonId(defendingPokemonId)) {
        res.status(400).send({ error: 'attackingPokemonId and defendingPokemonId must be integers between 0 and 150.' });
        return;
    }
    if (Number(attackingPokemonId) === Number(defendingPokemonId)) {
        res.status(400).send({ error: 'A Pokemon cannot attack itself.' });
        return;
    }
    if (!isValidMoveId(moveId)) {
        res.status(400).send({ error: 'moveId must be a positive whole number, e.g. 52 for ember.' });
        return;
    }

    const attackingPokemon = await findPokemonById(attackingPokemonId);
    const defendingPokemon = await findPokemonById(defendingPokemonId);
    if (!attackingPokemon || !defendingPokemon) {
        res.status(404).send({ error: 'Both Pokemon must be in your pokedex.' });
        return;
    }

    // Check the attacker knows the move before calling PokeAPI
    if (!attackingPokemon.moves.some((m) => moveIdFromUrl(m.url) === Number(moveId))) {
        res.status(400).send({ error: `${attackingPokemon.name} does not know move ${moveId}.` });
        return;
    }

    try {
        const move = await getMove(Number(moveId));
        const moveType = await getType(move.type.url);
        const report = buildAttackReport(attackingPokemon, defendingPokemon, move, moveType.damage_relations);
        res.status(200).send(report);
    } catch (error) {
        sendError(res, error, 'Error attacking Pokemon:');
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

const attacksFirst = (pokemon1, pokemon2) => {
    // Compare the speed stats of the two Pokémon and return the one with the higher speed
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
