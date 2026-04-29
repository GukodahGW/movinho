import "dotenv/config";

export async function queryTheMovieDbApi(keywords: number[]): Promise<any[]> {
    const withKeywords = keywords.join('%7C');
    const baseUrl = 'https://api.themoviedb.org/3/discover/movie?include_adult=true&include_video=false&sort_by=popularity.desc';

    const enUrl = `${baseUrl}&with_original_language=en&with_runtime.gte=60&with_keywords=${withKeywords}`;
    const ptUrl = `${baseUrl}&with_original_language=pt&with_runtime.gte=60&with_keywords=${withKeywords}`;

    const fetchOptions = {
        method: 'GET',
        headers: {
            'Authorization': `Bearer ${process.env.THE_MOVIE_DB_API_KEY}`,
            'accept': 'application/json'
        }
    };

    const fetchPage = (url: string, page: number) =>
        fetch(`${url}&page=${page}`, fetchOptions).then(response => {
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            return response.json();
        });

    const enPromises = [1, 2, 3, 4, 5].map(page => fetchPage(enUrl, page));
    const ptPromises = [1, 2, 3, 4, 5].map(page => fetchPage(ptUrl, page));

    const [enResults, ptResults] = await Promise.all([
        Promise.all(enPromises),
        Promise.all(ptPromises)
    ]);

    const allEnResults = enResults.flatMap(res => res.results);
    const allPtResults = ptResults.flatMap(res => res.results);

    return [...allEnResults, ...allPtResults];
}
