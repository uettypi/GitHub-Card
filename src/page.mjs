// Used both at build time and by the download button. Only pass a validated repo.
export function cardPage(repo, bundle) {
  return '<!doctype html>\n<html lang="zh-CN">\n<head>\n' +
    '<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    '<title>' + repo + ' · GitHub</title>\n' +
    '<style>html,body{margin:0;background:white}github-repo-card{display:block;width:100%;aspect-ratio:2}</style>\n' +
    '</head>\n<body>\n<github-repo-card repo="' + repo + '">' +
    '<a href="https://github.com/' + repo + '" target="_blank" rel="noopener noreferrer">' + repo +
    '</a></github-repo-card>\n' +
    '<script id="gh-card">\n' + bundle + '\n' +
    'const card = document.querySelector("github-repo-card");\n' +
    'if (window !== window.top) document.documentElement.style.overflow = "hidden";\n' +
    'const name = new URLSearchParams(location.search).get("repo");\n' +
    'if (name !== null) card.setAttribute("repo", name);\n' +
    'document.title = (card.repo || "GitHub") + " · GitHub Card";\n' +
    '<\/script>\n</body>\n</html>\n';
}
