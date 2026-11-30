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

const damageSummary = {
    damageDealt: Number,
    damageType: String,
}

// attackingPokemon / defendingPokemon = {
//     move: id,
//     types: String, [types[0].url]
//     stats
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

// get move by name
export const fetchMoveFromPokeAPI = async (req, res) => {
    const name = req.params.name;
    try {
        const response = await fetch(`${moveBaseUrl}${encodeURIComponent(name)}`)
        if (!response.ok) {
            res.status(response.status === 404 ? 404 : 502).send({ error: 'Move not found in the external API.' });
            return;
        }

        const data = await response.json()
        const moveData = {
            id: data.id,
            name: data.name,
            accuracy: data.accuracy,
            power: data.power,
            pp: data.pp,
            target: data.target?.name,
            type: { name: data.type?.name, url: data.type?.url }
        }
        res.status(200).send(moveData)
    } catch (error) {
        console.error('Error fetching move data:', error);
        res.status(500).send({ error: 'Internal server error' });
    }
}

const isValidBattler = (pokemon) =>
    pokemon?.stats &&
    typeof pokemon.stats.attack === 'number' &&
    typeof pokemon.stats.defense === 'number' &&
    Array.isArray(pokemon.types) &&
    pokemon.types.length > 0;

const isValidMove = (move) =>
    move?.damage_relations &&
    ['no_damage_to', 'half_damage_to', 'double_damage_to'].every((key) =>
        Array.isArray(move.damage_relations[key])
    );

// attack pokemon
export const attackPokemon = async (req, res) => {
    const { attackingPokemon, defendingPokemon, move } = req.body ?? {};

    if (!isValidBattler(attackingPokemon) || !isValidBattler(defendingPokemon) || !isValidMove(move)) {
        res.status(400).send({
            error: 'Request body needs attackingPokemon and defendingPokemon (with stats and types) and a move with damage_relations.'
        });
        return;
    }

    try {
        const damageSummary = damageDealt(attackingPokemon, defendingPokemon, move);
        res.status(200).send(damageSummary);
    } catch (error) {
        console.error('Error attacking Pokemon:', error);
        res.status(500).send({ error: 'Internal server error' });
    }
}

const doesDamage = (attackingPokemon, defendingPokemon) => {
    // Compare the attack stat of the attacking Pokémon with the defense stat of the defending Pokémon and return true if the attack is greater than the defense, otherwise return false
    const accuracyHit = Math.random() * 100 <= attackingPokemon.accuracy ? true : false;
    return accuracyHit && attackingPokemon.stats.attack > defendingPokemon.stats.defense;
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

// after getting the specific move data, compare the move cuurent pokemon's stats and type, calculate damage and return the damage
// can also look up what the defending pokemon is weak against (*_damage_from)
const damageDealt = (attackingPokemon, defendingPokemon, move) => {
// first see if the move is effective against the defending pokemon's type. if it is, then calculate damage based on the attacking pokemon's attack stat and the defending pokemon's defense stat. if not, return 0 damage.
    if (!doesDamage(attackingPokemon, defendingPokemon)) {
        return { damageDealt: 0, damageType: 'miss' };
    }

    const { attack } = attackingPokemon.stats;
    const { defense } = defendingPokemon.stats;
    const defendingType = defendingPokemon.types[0].name;
    const hitsType = (key) => move.damage_relations[key].some((type) => type.name === defendingType);

    let damageType;
    let rawDamage;
    if (hitsType('no_damage_to')) {
        damageType = 'none';
        rawDamage = 0;
    } else if (hitsType('half_damage_to')) {
        damageType = 'half';
        rawDamage = Math.floor(attack / 2) - defense;
    } else if (hitsType('double_damage_to')) {
        damageType = 'double';
        rawDamage = Math.floor(attack * 2) - defense;
    } else {
        damageType = 'normal';
        rawDamage = attack - defense;
    }

    // Damage can't heal the defender, so never go below 0.
    return { damageDealt: Math.max(0, rawDamage), damageType };
};