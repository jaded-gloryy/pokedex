// Trimmed-down PokeAPI responses containing only the fields the controllers read.

const stats = (hp, attack, defense, specialAttack, specialDefense, speed) => [
    { base_stat: hp, stat: { name: 'hp' } },
    { base_stat: attack, stat: { name: 'attack' } },
    { base_stat: defense, stat: { name: 'defense' } },
    { base_stat: specialAttack, stat: { name: 'special-attack' } },
    { base_stat: specialDefense, stat: { name: 'special-defense' } },
    { base_stat: speed, stat: { name: 'speed' } },
];

export const bulbasaurApi = {
    id: 1,
    name: 'bulbasaur',
    sprites: { front_default: 'https://img.example/1.png' },
    stats: stats(45, 49, 49, 65, 65, 45),
    types: [
        { type: { name: 'grass', url: 'https://pokeapi.co/api/v2/type/12/' } },
        { type: { name: 'poison', url: 'https://pokeapi.co/api/v2/type/4/' } },
    ],
    moves: [{ move: { name: 'tackle', url: 'https://pokeapi.co/api/v2/move/33/' } }],
};

export const charmanderApi = {
    id: 4,
    name: 'charmander',
    sprites: { front_default: 'https://img.example/4.png' },
    stats: stats(39, 52, 43, 60, 50, 65),
    types: [{ type: { name: 'fire', url: 'https://pokeapi.co/api/v2/type/10/' } }],
    moves: [{ move: { name: 'ember', url: 'https://pokeapi.co/api/v2/move/52/' } }],
};

export const tackleApi = {
    id: 33,
    name: 'tackle',
    accuracy: 100,
    power: 40,
    pp: 35,
    target: { name: 'selected-pokemon', url: 'https://pokeapi.co/api/v2/move-target/10/' },
    type: { name: 'normal', url: 'https://pokeapi.co/api/v2/type/1/' },
};

// Shapes used by POST /moves/attack (see comments in moveController.js).
export const fireMove = {
    name: 'ember',
    damage_relations: {
        no_damage_to: [],
        half_damage_to: [{ name: 'water' }, { name: 'fire' }, { name: 'rock' }],
        double_damage_to: [{ name: 'grass' }, { name: 'ice' }, { name: 'bug' }],
    },
};

export const normalMove = {
    name: 'tackle',
    damage_relations: {
        no_damage_to: [{ name: 'ghost' }],
        half_damage_to: [{ name: 'rock' }, { name: 'steel' }],
        double_damage_to: [],
    },
};

export const battler = (type, { attack = 120, defense = 40, accuracy = 100 } = {}) => ({
    accuracy,
    types: [{ name: type }],
    stats: { hp: 100, attack, defense, speed: 50 },
});
