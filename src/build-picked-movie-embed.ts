import {
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
} from "discord.js";
import { genresLabel, stars10, yearFromDate } from "./utils.js";

const TMDB_BACKDROP = "https://image.tmdb.org/t/p/w780";
const TMDB_POSTER = "https://image.tmdb.org/t/p/w500";

type Movie = {
    adult: boolean;
    backdrop_path?: string | null;
    poster_path?: string | null;
    genre_ids: number[];
    id: number;
    original_language?: string;
    original_title?: string;
    overview?: string;
    popularity?: number;
    release_date?: string;
    title: string;
    vote_average?: number;
    vote_count?: number;
};


export function buildMoviePickParts(movie: Movie) {
    const title = movie.title || movie.original_title || "Filme";
    const year = yearFromDate(movie.release_date);

    const overview =
        (movie.overview && movie.overview.trim()) ||
        "_Sem sinopse no catálogo. Se quiser, tente outra descrição._";

    const headerLine = [
        `**${year}**`,
        genresLabel(movie.genre_ids),
        (movie.original_language ?? "").toUpperCase() || "—",
    ].join(" • ");

    const embed = new EmbedBuilder()
        .setTitle(`🎬 ${title}`)
        .setDescription(
            `${headerLine}\n\n` +
            (overview.length > 600 ? overview.slice(0, 597) + "…" : overview)
        )
        .addFields(
            {
                name: "⭐ Nota",
                value:
                    movie.vote_average != null
                        ? `${movie.vote_average.toFixed(1)} / 10  ${stars10(movie.vote_average)}\n(${movie.vote_count ?? 0} votos)`
                        : "—",
                inline: true,
            },
            {
                name: "🔥 Popularidade",
                value: movie.popularity != null ? movie.popularity.toFixed(1) : "—",
                inline: true,
            },
            {
                name: "🔞 Adulto",
                value: movie.adult ? "Sim" : "Não",
                inline: true,
            }
        );

    if (movie.poster_path) embed.setThumbnail(`${TMDB_POSTER}${movie.poster_path}`);
    if (movie.backdrop_path) embed.setImage(`${TMDB_BACKDROP}${movie.backdrop_path}`);

    const tmdbUrl = `https://www.themoviedb.org/movie/${movie.id}`;
    const button = new ButtonBuilder()
        .setLabel(`Ver no TMDB`)
        .setStyle(ButtonStyle.Link)
        .setURL(tmdbUrl);

    return { embed, button };
}