# sgs-media

三国杀 OL「跨服换肤」用户脚本的**远程索引**仓库。脚本 3.9.0 起不再把皮肤表内嵌
改从这里取 —— 加武将、加皮肤、补语音时**只更新这个仓库，不用重新发脚本**。

## 目录

```
manifest.json                    # 入口：版本、两个包的文件名/sha256/条数
index/index_<hash8>.json         # 皮肤索引（yjcm 皮肤表 + 移动版全量索引 + 官方布局）
voice/voice_<hash8>.json         # 语音表（移动版 3 张 + yjcm 3 张）
tune/tune_<hash8>.json           # 逐皮肤构图（**只补本地没有的 key**，内置的永远优先）
```

两个包拆开是因为语音只在开语音功能时才需要，且和皮肤表的更新节奏不总同步。
文件名带**内容 hash**：这是唯一能可靠绕开 jsDelivr / 浏览器缓存的办法（`?v=` 无效，
`@sha` 也会回源滞后），所以每次内容变了文件名就变，客户端永远按 manifest 里的新名字取。

## 客户端怎么取

```
主源  https://gh-proxy.org/https://raw.githubusercontent.com/Garvin0522/sgs-media/main/manifest.json
备源  https://fastly.jsdelivr.net/gh/Garvin0522/sgs-media@main/manifest.json
备源  https://gcore.jsdelivr.net/gh/Garvin0522/sgs-media@main/manifest.json
```

分两种用途（v3.9.1 起）：

- **manifest 走 gh-proxy**：要"新"，≈60s 生效；
- **两个包走 jsDelivr**（`fastly` → `gcore` → `gh-proxy`）：要"快"，边缘缓存 + br 压缩
  （index 包 475 KB → 176 KB）。包名带内容 hash，所以 CDN 滞后也不会拿到旧内容，
  顶多是"新文件名还没同步"→ 404 → 落回 gh-proxy。都走 `fetch`（两个源都带 `Access-Control-Allow-Origin: *`，
游戏页也没有 CSP），所以脚本**不需要**为此新增 `@connect`，老用户不用重装。

拿到包之后：

1. 校验 `sha256`（对不上就丢掉，宁可继续用旧的）；
2. 校验 `minScript`（脚本太老就拒绝，避免吃到不认识的字段）；
3. 写进 `localStorage['__xcSgsMedia']`，下次冷启动先读它，再后台比对 manifest；
4. 热替换：清空 `SKIN_BY_KEY` 反查表、还原已下架皮肤的选择、重刷座位与选肤面板。

同一份 `at` 不会重复下载；失败按 30s → 1m → 2m → 4m → 8m → 30m 退避重试。

## 怎么更新

数据源仍是解包脚本那套生成器（`tools/build_index.py`、`build_mobile_index.py`、
`build_skin_layout.py`、`build_voice_table.py`、`build_yjcm_voice.py`）——它们把表写回
一个「带数据的 user.js」。然后：

```bash
python tools/build_remote_index.py            # 从带数据的脚本抽表，生成 manifest + 两个包
python tools/build_remote_index.py --verify   # 逐表比对，确认没搬错
git add -A && git commit -m "index: <at>" && git push
```

`build_remote_index.py` 默认从 `caojinyu/xc-cross-skin.user.js.v3.8.8.bak` 抽（活动脚本
里那几张表已经是空占位），换源用 `--from <带数据的脚本>`。

> 别手改这里的 json。要么重新生成，要么改生成器。

## 说明

- 数据来自游戏客户端解包（配表 + CDN 文件名映射），不含图片/音频本体，只有 id 与 md5 的对应关系。
- 纯数据仓库，没有代码，也没有构建流程。
