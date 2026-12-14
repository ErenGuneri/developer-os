export async function mountExperience(shell, styles, bodyClass = "") {
    const markup = fetch(shell).then(response => {
        if (!response.ok) throw new Error(`Could not load ${shell.pathname}: ${response.status}`);
        return response.text();
    });
    const stylesReady = styles.map(url => new Promise((resolve, reject) => {
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = url;
        link.onload = resolve;
        link.onerror = () => reject(new Error(`Could not load ${url.pathname}`));
        document.head.append(link);
    }));
    const [html] = await Promise.all([markup, ...stylesReady]);
    document.body.className = bodyClass;
    document.body.innerHTML = html;
}
