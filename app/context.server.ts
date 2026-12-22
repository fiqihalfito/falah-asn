import { createContext } from "react-router";
import type { SafeUser } from "./lib/session.server";

export const userContext = createContext<SafeUser | null>(null);
