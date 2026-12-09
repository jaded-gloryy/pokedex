import { type RouteConfig, route, index } from "@react-router/dev/routes";

export default [
    index("./routes/welcome.tsx"),
    route("/battle", "./routes/battleRedirect.tsx"),
    route("/:playerId", "./routes/home.tsx"),
    route("/:playerId/battle", "./views/battle.tsx"),
    route("/:playerId/encounter", "./routes/encounter.tsx"),
    route("/:playerId/online", "./routes/online.tsx"),
    route("/:playerId/pokemon/:pokemonId", "./routes/pokemonDetail.tsx"),
] satisfies RouteConfig;
