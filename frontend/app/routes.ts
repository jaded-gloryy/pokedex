import { type RouteConfig, route, index } from "@react-router/dev/routes";

export default [
    index("./routes/home.tsx"),
    route("/battle", "./views/battle.tsx"),
] satisfies RouteConfig;
