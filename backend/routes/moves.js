import express from 'express';
import { 
    fetchMoveFromPokeAPI,
    fetchMoveFromPokeAPIByName
 } from '../controllers/moveController.js';

const movesRouter = express.Router();

movesRouter.get('/:id', fetchMoveFromPokeAPI);       // GET /moves/52 or /moves/ember

export default movesRouter;