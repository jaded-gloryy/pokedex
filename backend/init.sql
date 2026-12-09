-- Schema for the pokedex. Safe to run more than once.
-- docker-compose runs it on first start; the tests run it against the test database.

-- pokemon is a cache of PokeAPI data, one row per species, shared by every player.
CREATE TABLE IF NOT EXISTS pokemon (
    id          INT PRIMARY KEY,
    name        TEXT NOT NULL UNIQUE,
    image_url   TEXT,
    stats       JSONB NOT NULL,
    types       TEXT[] NOT NULL,   -- type names; PokeAPI urls are rebuilt from them
    moves       TEXT[] NOT NULL,   -- every move the species can learn, by name
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS players (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name        TEXT NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- A player's saved team: up to 6 pokemon ids from their pokedex, leader first.
-- Added after the table, so databases created before it get the column too.
ALTER TABLE players ADD COLUMN IF NOT EXISTS team INT[] NOT NULL DEFAULT '{}'
    CHECK (cardinality(team) <= 6);

-- A player's pokedex is their rows here. Each player owns a species at most once,
-- with their own set of up to 4 learned moves.
CREATE TABLE IF NOT EXISTS owned_pokemon (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    player_id      UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    pokemon_id     INT  NOT NULL REFERENCES pokemon(id),
    learned_moves  TEXT[] NOT NULL CHECK (cardinality(learned_moves) <= 4),
    caught_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (player_id, pokemon_id)
);

-- Levels. Species rows cached before these columns have NULL level_up_moves and are
-- refreshed from PokeAPI the next time they're used. Owned pokemon from before levels
-- existed fought at level 50, so that's where they start; xp counts from their level.
ALTER TABLE pokemon ADD COLUMN IF NOT EXISTS level_up_moves JSONB;   -- [{ name, level }]
ALTER TABLE pokemon ADD COLUMN IF NOT EXISTS base_experience INT;
ALTER TABLE pokemon ADD COLUMN IF NOT EXISTS growth_rate TEXT;       -- PokeAPI growth rate name
ALTER TABLE owned_pokemon ADD COLUMN IF NOT EXISTS level INT NOT NULL DEFAULT 5
    CHECK (level BETWEEN 1 AND 100);
ALTER TABLE owned_pokemon ADD COLUMN IF NOT EXISTS xp INT NOT NULL DEFAULT 0 CHECK (xp >= 0);
ALTER TABLE owned_pokemon ALTER COLUMN level SET DEFAULT 5;   -- was 50 on early copies of this branch

-- Battles are saved whole after every change, so they survive a restart.
CREATE TABLE IF NOT EXISTS battles (
    id               UUID PRIMARY KEY,
    status           TEXT NOT NULL,
    turn             INT  NOT NULL,
    players          JSONB NOT NULL,   -- { [player uuid]: hand }
    pending_actions  JSONB NOT NULL DEFAULT '{}',
    winner_id        UUID REFERENCES players(id),
    end_reason       TEXT,
    log              JSONB NOT NULL DEFAULT '[]',
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Until there are player accounts, every request uses the first player's pokedex.
-- The computer is the opponent in battles against the computer.
INSERT INTO players (id, name) VALUES
    ('00000000-0000-0000-0000-000000000001', 'player'),
    ('00000000-0000-0000-0000-000000000002', 'computer')
ON CONFLICT DO NOTHING;
