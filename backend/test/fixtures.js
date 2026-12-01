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

// Builds a PokeAPI pokemon response with round numbers, for battle math.
export const pokemonApi = (id, name, type, { attack = 120, defense = 40, speed = 50, moves = [] } = {}) => ({
    id,
    name,
    sprites: { front_default: `https://img.example/${id}.png` },
    stats: stats(100, attack, defense, 50, 50, speed),
    types: [{ type: { name: type, url: `https://pokeapi.co/api/v2/type/${type}/` } }],
    // moves are [{ id, name }], saved with PokeAPI-style URLs that end in the id
    moves: moves.map((m) => ({ move: { name: m.name, url: `https://pokeapi.co/api/v2/move/${m.id}/` } })),
});

const moveApi = (id, name, type, typeId, accuracy, power) => ({
    id,
    name,
    accuracy,
    power,
    pp: 25,
    target: { name: 'selected-pokemon', url: 'https://pokeapi.co/api/v2/move-target/10/' },
    type: { name: type, url: `https://pokeapi.co/api/v2/type/${typeId}/` },
});

export const emberApi = moveApi(52, 'ember', 'fire', 10, 100, 40);
export const fireBlastApi = moveApi(126, 'fire-blast', 'fire', 10, 85, 110);
export const swiftApi = moveApi(129, 'swift', 'normal', 1, null, 60); // never misses

const typeRef = (name) => ({ name, url: `https://pokeapi.co/api/v2/type/${name}/` });

export const fireTypeApi = {
    id: 10,
    name: 'fire',
    damage_relations: {
        no_damage_to: [],
        half_damage_to: ['fire', 'water', 'rock', 'dragon'].map(typeRef),
        double_damage_to: ['grass', 'ice', 'bug', 'steel'].map(typeRef),
    },
};

export const normalTypeApi = {
    id: 1,
    name: 'normal',
    damage_relations: {
        no_damage_to: [typeRef('ghost')],
        half_damage_to: ['rock', 'steel'].map(typeRef),
        double_damage_to: [],
    },
};
