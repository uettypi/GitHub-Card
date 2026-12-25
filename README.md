# GitHub Card

把公开 GitHub 仓库嵌入博客。仓库名、简介和统计值是可以选中的 HTML 文本。点击卡片会在新标签页打开仓库。卡片按 GitHub 默认项目分享图的 1200 × 600 布局等比缩放，字体、图标和语言颜色表都已内置。

[在线生成卡片](https://uettypi.github.io/GitHub-Card/) · [查看实时示例](https://uettypi.github.io/GitHub-Card/card.html?repo=uettypi/Aero-Studio)

[![Aero Studio 实际卡片截图](preview.png)](https://uettypi.github.io/GitHub-Card/card.html?repo=uettypi/Aero-Studio)

## 从这里开始

打开[在线生成器](https://uettypi.github.io/GitHub-Card/)，输入仓库名或完整的 GitHub 仓库链接，点击「生成卡片」。默认示例为 uettypi/Aero-Studio。选择下列一种方式即可，无需上传文件或填写令牌。

| 博客支持的内容 | 用法 |
| --- | --- |
| 允许自定义 JavaScript | 选「内联 HTML」并复制代码，直接粘贴到博客的自定义 HTML 区块。复制结果包含完整脚本。 |
| 允许 iframe | 选择「iframe」，复制代码并粘贴到博客的自定义 HTML 区块。 |
| 可以修改主题模板 | 选择「Web 组件」。同一页面只需引入脚本一次，适合多张卡片。 |

如果平台同时过滤脚本和 iframe，文章内无法运行动态卡片。可以把卡片部署到静态站点，再在文章中放一个链接。支持自定义 HTML 的 Markdown 编辑器也可能在发布时过滤代码，建议检查发布后的页面。

### 用一个 HTML 文件展示不同仓库

在博客中插入以下代码。更换 repo 参数和对应的 title 即可展示其他公开仓库。

~~~html
<iframe src="https://uettypi.github.io/GitHub-Card/card.html?repo=uettypi/Aero-Studio"
  title="uettypi/Aero-Studio" loading="lazy"
  style="display:block;width:100%;aspect-ratio:2/1;border:0"></iframe>
~~~

### 在主题里引入 Web 组件

~~~html
<script defer src="https://uettypi.github.io/GitHub-Card/github-card.js"></script>
<github-repo-card repo="uettypi/Aero-Studio"></github-repo-card>
<github-repo-card repo="cli/cli"></github-repo-card>
~~~

组件使用 Shadow DOM 隔离样式。可设置外层容器的最大宽度。直接修改 repo 属性可切换项目，调用组件的 refresh() 可以手动刷新。

## 数据怎样更新

- 首次可见时读取 GitHub 公开 API，近期缓存可直接复用。卡片可见时每 2 分钟检查仓库名、头像地址、简介、Stars 和 Forks。滚出可视区或切到后台后暂停。重新可见时检查是否需要同步。
- GitHub 的未关闭事项总数包含 PR。卡片优先减去打开的 PR 数，分页不可用时再查询 Issue 搜索接口。总数没变时最多复用 4 分钟。简介过长会截断，可在桌面端悬停查看全文。
- 语言色带按代码字节数绘制。贡献者和语言分布通常每 15 分钟刷新一次，仓库推送时间变化时提前更新。贡献者采用含匿名作者的公开分页数据，可能与 GitHub 网页去重口径不同。
- 更新采用轮询。GitHub 服务缓存、浏览器头像缓存和 API 限流都可能造成延迟。同页的相同仓库会合并请求。访问出错时尽量保留原数据，未能获取的统计用破折号表示。无法访问的仓库会显示提示。
- 读者的浏览器会连接 api.github.com 和 avatars.githubusercontent.com。若博客使用严格的内容安全策略，需允许相关请求、内嵌字体及相应脚本和样式。也可将独立文件托管到允许执行脚本的站点并使用 iframe。

## 静态部署

本仓库的 [GitHub Actions 工作流](.github/workflows/pages.yml) 在 main 分支更新后自动测试、构建，并将 dist 目录发布到 GitHub Pages。线上版使用浏览器直接访问 GitHub 公开 API，支持常规四项统计。仓库数据变化时无需重新部署。

也可以下载项目，双击打开 [dist/index.html](dist/index.html) 使用本地生成器，或将 dist 下的三个文件一起上传到自己的静态站点。只使用 iframe 时，单独上传 [dist/card.html](dist/card.html) 并替换嵌入代码中的文件地址即可。

## 可选的 Node 服务

只需常规四项统计时使用 dist 即可。需要额外展示 Used by 或 Discussions 时，可在装有 Node.js 22 或更高版本的设备上从项目根目录运行以下命令。服务运行无需安装第三方包。

~~~sh
npm start
~~~

打开 [本地生成器](http://127.0.0.1:4173/)，也可查看 [GitHub CLI 卡片](http://127.0.0.1:4173/card.html?repo=cli/cli)。默认只监听本机，可通过 HOST、PORT 配置监听地址。给博客读者使用时，需将服务部署在可访问的 HTTPS 地址，再复制该地址下生成的 iframe 或 Web 组件代码。本机地址仅供本地测试。下载的独立文件和内联版始终使用常规数据。

服务利用 GitHub 公开侧栏补充贡献者和依赖数，针对开启讨论的仓库读取公开讨论列表的首页与尾页。扩展数据缓存 10 分钟。Used by 高于 Issues 时优先展示 Used by，有可验证的讨论数时增加 Discussions。数据源不可用或 GitHub 更改页面结构时回退到常规统计。该规则是基于参考图的近似，个别仓库的统计项目、字体、换行和官方生成结果可能略有不同。仓库自行上传的封面图不在复现范围内。

在支持 setGlobalProxyFromEnv 的 Node 版本上，服务优先沿用 HTTPS_PROXY。Windows 下还会识别已启用的本机回环代理，只作用于服务进程，不修改系统设置。可设置 NODE_USE_ENV_PROXY=0 停止探测 Windows 本机代理。

## 维护

修改 src 后运行 npm run build 重新生成 dist。用 npm test 运行离线单元测试。若要在本机 Chrome 进行浏览器回归测试，先运行 npm ci，再运行 npm run test:browser。可通过 CHANNEL 指定其他已安装的 Chromium 浏览器通道。

运行 npm run colors 可从 GitHub Linguist 更新颜色表，也可以通过 node tools/update-colors.mjs 路径/languages.yml 读取本地文件。更新后重新构建。

## 来源与许可

- [GitHub 默认分享图生成机制](https://github.blog/open-source/git/framework-building-open-graph-images/) 和 [示例分享图](https://opengraph.githubassets.com/1/uettypi/Aero-Studio)
- [GitHub 仓库 API](https://docs.github.com/en/rest/repos/repos)、[拉取请求 API](https://docs.github.com/en/rest/pulls/pulls) 与 [API 限流说明](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api)
- [Mona Sans](https://github.com/github/mona-sans) 的 Regular 和 ExtraBold 字体遵循 SIL OFL 1.1，见 [许可](licenses/mona-sans.txt)。
- [Octicons 17.12.0](https://github.com/primer/octicons) 和 [Linguist 配色](https://github.com/github-linguist/linguist/blob/main/lib/linguist/languages.yml) 遵循 MIT 许可，见 [图标许可](licenses/octicons.txt) 与 [配色许可](licenses/linguist.txt)。

本项目为独立制作的嵌入组件。GitHub 名称和标识归各自权利人所有。
