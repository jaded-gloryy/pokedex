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
    damage_class: { name: 'physical', url: 'https://pokeapi.co/api/v2/move-damage-class/2/' },
    priority: 0,
    meta: {
        ailment: { name: 'none', url: 'https://pokeapi.co/api/v2/move-ailment/0/' },
        ailment_chance: 0,
        crit_rate: 0,
        drain: 0,
        healing: 0,
    },
};

// Builds a PokeAPI pokemon response with round numbers, for battle math.
// Base stats become level 50 battle stats: hp 50 -> 125, attack 120 -> 140, defense 40 -> 60,
// special 50 -> 70, speed 50 -> 70, speed 90 -> 110.
// `type` is one type name or an array of them.
export const pokemonApi = (id, name, type, {
    hp = 50,
    attack = 120,
    defense = 40,
    specialAttack = 50,
    specialDefense = 50,
    speed = 50,
    moves = [],
} = {}) => ({
    id,
    name,
    sprites: { front_default: `https://img.example/${id}.png` },
    stats: stats(hp, attack, defense, specialAttack, specialDefense, speed),
    types: [type].flat().map((t) => ({ type: { name: t, url: `https://pokeapi.co/api/v2/type/${t}/` } })),
    // moves are [{ id, name }], saved with PokeAPI-style URLs that end in the id
    moves: moves.map((m) => ({ move: { name: m.name, url: `https://pokeapi.co/api/v2/move/${m.id}/` } })),
});

const moveApi = (id, name, type, typeId, accuracy, power, {
    damageClass = 'physical',
    priority = 0,
    ailment = 'none',
    ailmentChance = 0,
    critRate = 0,
    drain = 0,
} = {}) => ({
    id,
    name,
    accuracy,
    power,
    pp: 25,
    priority,
    target: { name: 'selected-pokemon', url: 'https://pokeapi.co/api/v2/move-target/10/' },
    type: { name: type, url: `https://pokeapi.co/api/v2/type/${typeId}/` },
    damage_class: { name: damageClass, url: `https://pokeapi.co/api/v2/move-damage-class/${damageClass}/` },
    meta: {
        ailment: { name: ailment, url: `https://pokeapi.co/api/v2/move-ailment/${ailment}/` },
        ailment_chance: ailmentChance,
        crit_rate: critRate,
        drain,
        healing: 0,
    },
});

// Physical unless noted, so the attacker's 120 attack is what counts
export const emberApi = moveApi(52, 'ember', 'fire', 10, 100, 40);
export const fireBlastApi = moveApi(126, 'fire-blast', 'fire', 10, 85, 110);
export const swiftApi = moveApi(129, 'swift', 'normal', 1, null, 60); // never misses
export const flamethrowerApi = moveApi(53, 'flamethrower', 'fire', 10, 100, 90, {
    damageClass: 'special', ailment: 'burn', ailmentChance: 10,
});
export const quickAttackApi = moveApi(98, 'quick-attack', 'normal', 1, 100, 40, { priority: 1 });
export const doubleEdgeApi = moveApi(38, 'double-edge', 'normal', 1, 100, 120, { drain: -33 });
export const gigaDrainApi = moveApi(202, 'giga-drain', 'grass', 12, 100, 75, { damageClass: 'special', drain: 50 });
export const highJumpKickApi = moveApi(136, 'high-jump-kick', 'fighting', 2, 90, 130);
export const protectApi = moveApi(182, 'protect', 'normal', 1, null, null, { damageClass: 'status', priority: 4 });
export const endureApi = moveApi(203, 'endure', 'normal', 1, null, null, { damageClass: 'status', priority: 4 });
export const willOWispApi = moveApi(261, 'will-o-wisp', 'fire', 10, 85, null, { damageClass: 'status', ailment: 'burn' });
export const toxicApi = moveApi(92, 'toxic', 'poison', 4, 90, null, { damageClass: 'status', ailment: 'poison' });
export const struggleApi = moveApi(165, 'struggle', 'normal', 1, null, 50, { drain: -25 });
export const surfApi = moveApi(57, 'surf', 'water', 11, 100, 90, { damageClass: 'special' });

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

export const grassTypeApi = {
    id: 12,
    name: 'grass',
    damage_relations: {
        no_damage_to: [],
        half_damage_to: ['fire', 'grass', 'poison', 'flying', 'bug', 'dragon', 'steel'].map(typeRef),
        double_damage_to: ['water', 'ground', 'rock'].map(typeRef),
    },
};

export const fightingTypeApi = {
    id: 2,
    name: 'fighting',
    damage_relations: {
        no_damage_to: [typeRef('ghost')],
        half_damage_to: ['flying', 'poison', 'bug', 'psychic', 'fairy'].map(typeRef),
        double_damage_to: ['normal', 'rock', 'steel', 'ice', 'dark'].map(typeRef),
    },
};

export const poisonTypeApi = {
    id: 4,
    name: 'poison',
    damage_relations: {
        no_damage_to: [typeRef('steel')],
        half_damage_to: ['poison', 'ground', 'rock', 'ghost'].map(typeRef),
        double_damage_to: ['grass', 'fairy'].map(typeRef),
    },
};
