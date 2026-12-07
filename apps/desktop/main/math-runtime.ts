// One worker-only bundle avoids thousands of module reads at worker startup.
export { create, all } from "mathjs";
