import "dotenv/config";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import readline from "node:readline";

import { Document } from "@langchain/core/documents";
import { OpenAIEmbeddings } from "@langchain/openai";
import { QdrantClient } from "@qdrant/js-client-rest";

function normalizeName(name: string) {
    return name.trim().toLowerCase();
}

async function main() {

    // Your local Qdrant (default docker is usually http://localhost:6333)
    const QDRANT_URL = process.env.QDRANT_URL ?? "http://localhost:6333";
    const QDRANT_API_KEY = process.env.QDRANT_API_KEY;
    const COLLECTION = process.env.QDRANT_COLLECTION ?? "tags";

    const embeddings = new OpenAIEmbeddings({
        model: "text-embedding-3-small",
    });

    const client = new QdrantClient({
        url: QDRANT_URL,
        apiKey: QDRANT_API_KEY,
    });

    // Compute embedding dimension once (so we can create collection config safely)
    const dim = (await embeddings.embedQuery("dimension probe")).length;

    const ensureCollection = async () => {
        const collections = await client.getCollections();
        const exists = collections.collections.some((collection) => collection.name === COLLECTION);

        if (!exists) {
            await client.createCollection(COLLECTION, {
                vectors: { size: dim, distance: "Cosine" },
            });
        }
    };

    const upsertBatch = async (docs: Document[]) => {
        if (!docs.length) return;

        const vectors = await embeddings.embedDocuments(docs.map((doc) => doc.pageContent));
        const points = vectors.map((vector, idx) => ({
            id: randomUUID(),
            vector,
            payload: {
                content: docs[idx].pageContent,
                metadata: docs[idx].metadata,
            },
        }));

        await client.upsert(COLLECTION, { wait: true, points });
    };

    await ensureCollection();

    const rl = readline.createInterface({
        input: fs.createReadStream("tags.jsonl", { encoding: "utf8" }),
        crlfDelay: Infinity,
    });

    const BATCH_SIZE = 500;
    let batch: Document[] = [];

    let lineCount = 0;

    for await (const line of rl) {
        lineCount++;
        if (lineCount % 1000 === 0) console.log(`read ${lineCount}`);

        const trimmed = line.trim();
        if (!trimmed) continue;

        const obj = JSON.parse(trimmed) as { id: number; name: string };

        batch.push(
            new Document({
                pageContent: `tag: ${normalizeName(obj.name)}`,
                metadata: { id: obj.id, name: obj.name },
            })
        );

        if (batch.length >= BATCH_SIZE) {
            console.log(`upserting ${batch.length}...`);
            await upsertBatch(batch);
            console.log(`upsert done`);
            batch = [];
        }
    }

    // flush final batch
    if (batch.length) {
        await upsertBatch(batch);
    }

    console.log(`✅ Indexed into Qdrant collection "${COLLECTION}" at ${QDRANT_URL}`);
}

main().catch(console.error);
