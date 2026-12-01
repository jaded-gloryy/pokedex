import { 
    isValidPokemonId,
    isValidMoveId, 
    sendError
 } from './validation.js';
import { findPokemonById } from '../store.js';

// start battle
export const startBattle = (req, res) => {
    
}

//get battle by id
export const getBattleById = (req, res) => {
    const battleId = req.params.id;

    try {
        // logic to get battle by id
        const battle = {}; // Replace with actual logic to retrieve the battle
        res.status(200).send(battle); 
    } catch (error) {
        sendError(res, error, 'Error retrieving battle:');
    }
}

// fcn to leave battle
export const leaveBattle = () => {
    // logic to leave battle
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
// placeholder for use item
export const useItem = () => {
    // logic to use item
}

// placeholder for replace active pokemon
export const replaceActivePokemon = () => {
    // logic to replace active pokemon in battle
}   

// helpers

// generate battle id
const generateBattleId = () => {

}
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