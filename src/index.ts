import "dotenv/config";
import { Client, GatewayIntentBits, Events, MessageFlags, ActionRowBuilder, ButtonBuilder } from "discord.js";
import { availableCommands } from "./commands/index.js";

const client = new Client({
    intents: [GatewayIntentBits.Guilds] // slash commands precisam basicamente disso
});

client.once(Events.ClientReady, (c) => {
    console.log(`🤖 Logado como ${c.user.tag}`);
});

client.on(Events.InteractionCreate, async (interaction) => {
    if (!interaction.isChatInputCommand()) return;

    if (!(interaction.commandName in availableCommands)) return;

    try {
        availableCommands[interaction.commandName](interaction);
    } catch (e) {
        console.error(e);
    }
});

client.login(process.env.DISCORD_TOKEN);