import "dotenv/config";
import { REST, Routes, SlashCommandBuilder } from "discord.js";

// Comandos (JSON)
const commands = [
    new SlashCommandBuilder()
        .setName("movinho-shuffle")
        .setDescription("Shuffle movies")
        .addStringOption(opt =>
            opt
                .setName("query")
                .setDescription("Your search / description")
                .setRequired(true)
        )
];

const token = process.env.DISCORD_TOKEN!;
const clientId = process.env.CLIENT_ID!;
const guildId = process.env.GUILD_ID!;

const rest = new REST({ version: "10" }).setToken(token);

async function main() {
    // Registro por GUILD = aparece rápido pra testar
    await rest.put(Routes.applicationGuildCommands(clientId, guildId), {
        body: commands
    });

    console.log("✅ Slash commands registrados na guild!");
}

main().catch((err) => {
    console.error("Erro ao registrar comandos:", err);
    process.exit(1);
});