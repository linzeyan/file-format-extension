# File Format Viewer

在瀏覽器打開 JSON、YAML、XML 這些檔案的網址，看到的是可以展開、收合、複製的清單，不是一整片字。Chrome 和 Firefox 的擴充套件。

可以先在 [網站](https://linzeyan.github.io/file-format-extension/) 上試用。

![同一個 forecast.json，裝了擴充套件之後變成可以展開的清單](site/img/viewer.png)

- **清單**：JSON、YAML、XML、TOML 和 ini 變成可以一層一層展開的清單，旁邊寫著裡面有幾項。方向鍵也能走，按 Enter 複製路徑。
- **複製**：滑鼠移到那一列，複製值，或複製 `hourly[3].temp` 這樣的路徑。
- **原文**：按 Raw 看原本的檔案，多了顏色和行號，內容一個字都不改。寫錯格式的檔案會直接顯示原文。
- **腳本**：shell 腳本和 Dockerfile 有顏色和行號，Vagrantfile 有行號。
- **主題**：跟著系統切換深色和淺色，也可以固定一種。
- **關掉**：按 Disable site，那個網站就恢復原樣；在選項頁可以重新打開，或關掉某一種格式。

超過 10 MB 的檔案不處理，留給瀏覽器自己顯示。

## 安裝

還沒有上架到擴充套件商店，要自己載入。檔案在 [最新的發行版](https://github.com/linzeyan/file-format-extension/releases/latest)。

### Chrome

1. 下載檔名結尾是 `chrome.zip` 的檔案，解壓縮到一個不會刪掉的資料夾。
2. 在網址列輸入 `chrome://extensions`，打開右上角的「開發人員模式」。
3. 按「載入未封裝項目」，選剛才的資料夾。

要看自己電腦上的檔案，到這個擴充套件的「詳細資料」打開「允許存取檔案網址」。

### Firefox

1. 下載檔名結尾是 `firefox.zip` 的檔案，不用解壓縮。
2. 在網址列輸入 `about:debugging#/runtime/this-firefox`。
3. 按「載入暫用附加元件…」，選剛才的檔案。關掉 Firefox 後要再載入一次。

Firefox 有兩種檔案會自己先接手：

- **JSON**：到 `about:config` 把 `devtools.jsonview.enabled` 改成 `false`，就會改用這個擴充套件。
- **XML**：伺服器以 XML 類型送出的檔案，維持 Firefox 自己的顯示；以純文字送出的 XML 不受影響。

裝好之後，打開 [forecast.json](https://linzeyan.github.io/file-format-extension/demo/forecast.json) 看看有沒有變。

## 隱私

解析和上色都在瀏覽器裡做，不連線，也不收集任何資料。它只記得你選的主題、關掉的格式和網站；這些設定存在瀏覽器裡，有開瀏覽器同步的話會跟著你的帳號走。

## 開發

需要 Node.js 22、pnpm 和 `rsvg-convert`（`brew install librsvg`，用來產生圖示）。

```bash
make setup   # 安裝依賴和 pre-push hook
make run     # 打開載好擴充套件的 Chrome，改了程式會自己更新
make check   # push 和打 tag 之前要過的檢查
make site    # 把產品網站建到 build/site
```

`make` 會列出全部的指令。推 `v*` tag 後，GitHub Actions 會建好兩個瀏覽器的 zip 並發行。

## 贊助

贊助完全自願，不會解鎖任何功能。除了 Ko-fi，也可以用 [USDT 或 BTC](https://linzeyan.github.io/zh-tw/support/)。

<a href="https://ko-fi.com/C7A32D2NFU"><img height="36" src="https://storage.ko-fi.com/cdn/kofi6.png?v=6" alt="Buy Me a Coffee at ko-fi.com"></a>
