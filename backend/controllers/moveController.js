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
    updatedHp: Number,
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
        const response = await fetch(`${moveBaseUrl}/${name}`)
        if (response.ok){
            data = response.json()
            const moveData = {
                id: data.id,
                name: data.name,
                accuracy: data.accuracy,
                power: data.power,
                pp: data.pp,
                target: data.target,
                type: data.type.keys().map(() => {})

            }
            res.status(200).send(moveData)
        }
    } catch (error) {
        console.error('Error fetching Pokemon data:', error);
    }
}

const doesDamage = (attackingPokemon, defendingPokemon) => {
    // Compare the attack stat of the attacking Pokémon with the defense stat of the defending Pokémon and return true if the attack is greater than the defense, otherwise return false
    const accuracyHit = Math.random() * 100 <= attackingPokemon.accuracy ? true : false;
    return accuracyHit && attackingPokemon.stats.attack > defendingPokemon.stats.defense;
};


// Helper functions
const updateHp = (hp, damage) => {
    // Update the HP of the defending Pokémon after taking damage
    hp -= damage;
    if (hp < 0) {
        hp = 0;
    }
    return hp;
};

const attacksFirst = (pokemon1, pokemon2) => {
    // Compare the speed stats of the two Pokémon and return the one with the higher speed
    return pokemon1.stats.speed > pokemon2.stats.speed ? pokemon1 : pokemon2;
};

// after getting the specific move data, compare the move cuurent pokemon's stats and type, calculate damage and return the damage
// can also look up what the defending pokemon is weak against (*_damage_from)
const damageDealt = (attackingPokemon, defendingPokemon, move) => {
// first see if the move is effective against the defending pokemon's type. if it is, then calculate damage based on the attacking pokemon's attack stat and the defending pokemon's defense stat. if not, return 0 damage.
    if (!doesDamage(attackingPokemon, defendingPokemon)) {
        return 0;
    }

    var damageSummary = {
        damageDealt: 0,
        damageType: '',
        updatedHp: defendingPokemon.stats.hp
    }

    if (move.damage_relations.no_damage_to.some((type) => type.name === defendingPokemon.types[0].name)) {
        const summary = {
            damageDealt: 0,
            damageType: 'none',
            updatedHp: defendingPokemon.stats.hp
        }

        updatedDamageSummary =  {...damageSummary, ...summary}
    } else if (move.damage_relations.half_damage_to.some((type) => type.name === defendingPokemon.types[0].name)) {
        const summary = {
            damageDealt: Math.floor(attackingPokemon.stats.attack / 2) - defendingPokemon.stats.defense,
            damageType: 'half',
            updatedHp: updateHp(defendingPokemon.stats.hp, Math.floor(attackingPokemon.stats.attack / 2) - defendingPokemon.stats.defense)
        }

        updatedDamageSummary =  {...damageSummary, ...summary}
    } else if (move.damage_relations.double_damage_to.some((type) => type.name === defendingPokemon.types[0].name)) {
        const summary = {
            damageDealt: Math.floor(attackingPokemon.stats.attack * 2) - defendingPokemon.stats.defense,
            damageType: 'double',
            updatedHp: updateHp(defendingPokemon.stats.hp, Math.floor(attackingPokemon.stats.attack * 2) - defendingPokemon.stats.defense)
        }
        updatedDamageSummary =  {...damageSummary, ...summary}
    } else {
        const summary = {
            damageDealt: attackingPokemon.stats.attack - defendingPokemon.stats.defense,
            damageType: 'normal',
            updatedHp: updateHp(defendingPokemon.stats.hp, attackingPokemon.stats.attack - defendingPokemon.stats.defense)
        }
        updatedDamageSummary =  {...damageSummary, ...summary}
    }

    //may also want to return the damage type (double, half, normal)  and so that the frontend can display it to the user.
    return updatedDamageSummary;
};


// endpoint calculateDamage

