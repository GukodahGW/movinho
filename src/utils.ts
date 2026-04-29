import { movieGenresMap } from "./consts/movie-genres.js";

export function genresLabel(ids: number[]) {
    const names = ids
        .map(id => movieGenresMap.get(id))
        .filter(Boolean) as string[];

    return names.length ? names.join(" • ") : "—";
}

export function yearFromDate(date?: string) {
    return date?.slice(0, 4) ?? "—";
}

export function stars10(v?: number) {
    if (v == null) return "—";
    const stars = Math.round((v / 10) * 5);
    return "★".repeat(stars) + "☆".repeat(5 - stars);
}