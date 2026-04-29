import "dotenv/config";
import { OpenAIEmbeddings, ChatOpenAI } from "@langchain/openai";
import { ChatPromptTemplate } from "@langchain/core/prompts";
import { QdrantClient } from "@qdrant/js-client-rest";
import z from "zod";

type QdrantPoint = {
    payload?: {
        content?: string;
        metadata?: Record<string, any>;
    };
};

export async function ragMoviesKeywords(userInput: string) {
    const QDRANT_URL = process.env.QDRANT_URL ?? "http://localhost:6333";
    const QDRANT_API_KEY = process.env.QDRANT_API_KEY;
    const COLLECTION = process.env.QDRANT_COLLECTION ?? "tags";

    const embeddings = new OpenAIEmbeddings({ model: "text-embedding-3-small" });
    const client = new QdrantClient({
        url: QDRANT_URL,
        apiKey: QDRANT_API_KEY,
    });
    const llm = new ChatOpenAI({ model: "gpt-5-nano" });

    const enUSUserInput = await llm.invoke([
        "You should return this exact text on en-US, with any extra word: ",
        userInput
    ]);

    const ptBRVector = await embeddings.embedQuery(userInput);

    const ensureCollection = async () => {
        const collections = await client.getCollections();
        const exists = collections.collections.some((collection) => collection.name === COLLECTION);

        if (!exists) {
            await client.createCollection(COLLECTION, {
                vectors: { size: ptBRVector.length, distance: "Cosine" },
            });
        }
    };

    const queryByVector = async (vector: number[], limit: number) => {
        const results = (await client.query(COLLECTION, {
            query: vector,
            limit,
            with_payload: ["metadata", "content"],
            with_vector: false,
        })) as { points?: QdrantPoint[] };

        return (results.points ?? []).map((point) => ({
            pageContent: point.payload?.content ?? "",
            metadata: (point.payload?.metadata ?? {}) as Record<string, any>,
        }));
    };

    //filme sobre o holocausto => a movie about holocaust

    await ensureCollection();

    const enUSVector = await embeddings.embedQuery(enUSUserInput.content.toString());

    const enUSdocs = await queryByVector(enUSVector, 30);
    const ptBRdocs = await queryByVector(ptBRVector, 30);

    const enUSContext = enUSdocs
        .map((d) => {
            const { id } = d.metadata;
            return `id: ${id} ${d.pageContent}`;
        })
        .join("\n\n---\n\n");

    const ptBRContext = ptBRdocs
        .map((d) => {
            const { id } = d.metadata;
            return `id: ${id} ${d.pageContent}`;
        })
        .join("\n\n---\n\n");


    const prompt = ChatPromptTemplate.fromMessages([
        "Use ONLY the context below. If something isn’t supported, say so.",
        "",
        "CONTEXT:",
        ptBRContext,
        enUSContext,
        "",
        "You should return just the 8 tags with their names and ids that are mos close to the movie description bellow. Remember that the tags will be on US english and brazilian portuguese and you should handle the translation to check the mos accurate tag to be returned.",
        "",
        "QUESTION:",
        userInput,
    ]);

    const structuredLLM = llm.withStructuredOutput(z.object({ tags: z.array(z.object({ id: z.number().int(), name: z.string() })) }), { name: "extract" });
    const chain = prompt.pipe(structuredLLM);

    const out = await chain.invoke({
        format_instructions: "",
    });

    return out.tags;
}
