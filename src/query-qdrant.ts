import "dotenv/config";
import { OpenAIEmbeddings } from "@langchain/openai";
import { QdrantClient } from "@qdrant/js-client-rest";

type QdrantPoint = {
  payload?: {
    metadata?: {
      id?: number;
      name?: string;
    };
  };
};

export async function qdrantQuery(query: string): Promise<any> {
  const QDRANT_URL = process.env.QDRANT_URL ?? "http://localhost:6333";
  const QDRANT_API_KEY = process.env.QDRANT_API_KEY;
  const COLLECTION = process.env.QDRANT_COLLECTION ?? "tags";

  const embeddings = new OpenAIEmbeddings({ model: "text-embedding-3-small" });
  const client = new QdrantClient({
    url: QDRANT_URL,
    apiKey: QDRANT_API_KEY,
  });

  const queryVector = await embeddings.embedQuery(query);

  const collections = await client.getCollections();
  const exists = collections.collections.some((collection) => collection.name === COLLECTION);

  if (!exists) {
    await client.createCollection(COLLECTION, {
      vectors: { size: queryVector.length, distance: "Cosine" },
    });
  }

  const results = (await client.query(COLLECTION, {
    query: queryVector,
    limit: 10,
    with_payload: ["metadata"],
    with_vector: false,
  })) as { points?: QdrantPoint[] };

  return (results.points ?? []).map((point) => {
    const metadata = (point.payload?.metadata ?? {}) as { id?: number; name?: string };
    return { id: metadata.id, name: metadata.name };
  });
}
