import { ChatInputCommandInteraction, CacheType, ActionRowBuilder, ButtonBuilder } from "discord.js";
import { buildMoviePickParts } from "../build-picked-movie-embed.js";
import { queryTheMovieDbApi } from "../query-the-movie-db-api.js";
import { ragMoviesKeywords } from "../rag.js";
import { randomInt } from "crypto";

function pickThreeRandomMovies<T>(arr: readonly T[]): T[] | null {
    if (arr.length === 0) return null;

    let movieOneIndex = randomInt(arr.length);
    let movieTwoIndex;
    let movieThreeIndex;

    do {
        movieTwoIndex = randomInt(arr.length);
    } while (movieOneIndex == movieTwoIndex)

    do {
        movieThreeIndex = randomInt(arr.length);
    } while (movieTwoIndex == movieThreeIndex)

    return [arr[movieOneIndex], arr[movieTwoIndex], arr[movieThreeIndex]]!;
}

export async function movinhoShuffle(interaction: ChatInputCommandInteraction<CacheType>) {
    await interaction.deferReply();

    const CINEFILO_ROLE_ID = '1464047658313453588';

    const requesterHasRequiredRoles = Array.from(interaction.member?.roles as string[]).includes(CINEFILO_ROLE_ID)

    if (!requesterHasRequiredRoles) {
        await interaction.editReply('Você não tem permissão para usar este comando.');
        return;
    }

    const query = interaction.options.getString("query", true);

    const matchedMovieKeywords = await ragMoviesKeywords(query)

    const moviePool = await queryTheMovieDbApi(matchedMovieKeywords.map(mmk => mmk.id))

    const pickedMovies = pickThreeRandomMovies(moviePool);

    const parts = pickedMovies?.map(buildMoviePickParts);
    const embeds = parts?.map((p, idx) => p.embed.setFooter({ text: `Pick #${idx + 1}` }));

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
        ...parts!.map((p, idx) => p.button.setLabel(`TMDB #${idx + 1}`))
    );

    await interaction.editReply({
        content: "🎯 Aqui vão 3 sugestões:",
        embeds,
        components: [row],
    });
}