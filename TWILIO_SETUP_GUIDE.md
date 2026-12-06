# Twilio 帳號註冊與免費 USD $25 Promo Code 申請指南

> [!IMPORTANT]
> **時程警告**：官方 Promo Code 審核約需 **3 個工作天**，且 **2026/12/23 – 2027/01/04 冬季假期暫停發放**（限量先申請先得，申請截止 `2027/01/22 12:00 PM PT`）。建議**今天立刻送出申請**！

---

## 步驟一：註冊 Devpost 並報名 Twilio Voice AI Hackathon（約 2 分鐘）

1. 前往官方賽事頁面：[https://twilio.devpost.com/](https://twilio.devpost.com/)
2. 點擊右上角 **Log in / Sign up** 登入或建立免費 Devpost 帳號。
3. 回到賽事主頁，點擊藍色按鈕 **Join hackathon** 完成報名（必須勾選同意 Official Rules 與 Twilio Privacy Policy）。

---

## 步驟二：填寫官方 USD $25 Twilio Promo Code 申請表（約 2 分鐘）

1. 報名完成後，點選賽事頁面上方的 **Resources** 分頁（網址：`https://twilio.devpost.com/resources`）。
2. 在頁面中找到 **Twilio Credit Request Form / Promo Code Request** 表單連結並填寫送出（請使用與 Devpost 相同的 Email，每人限領 1 組）。
3. **留意信箱身分驗證信**：Devpost 為了防止機器人濫領，審核通過後會從 `credits@devpost.com` 寄出驗證信（透過 Didit 進行簡短真人驗證）。收到信後請於期限內完成驗證，即會取得專屬的 **USD $25 Promo Code**。

---

## 步驟三：建立免費 Twilio Trial 帳號（免信用卡，約 2 分鐘）

> 即使 Promo Code 還在審核中，也可以先註冊 Trial 帳號並取得 `Account SID` 與 `Auth Token`。

1. 前往：[https://www.twilio.com/try-twilio](https://www.twilio.com/try-twilio)
2. 填寫姓名、Email、密碼（不需要綁定信用卡），完成 Email 與台灣手機門號（`+886`）簡訊驗證。
3. 登入 **Twilio Console**（`https://console.twilio.com/`）：
   - 記下首頁 **Account Info** 區塊中的：
     - `Account SID`（`ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx`）
     - `Auth Token`

> [!NOTE]
> **為什麼一定要等 Promo Code 升級？**
> Twilio 免費 Trial 帳號（30 天有效）**無法開啟 ConversationRelay**，且外撥／來電會強制播放 Trial 語音提示並限制已驗證門號。套用免費 $25 Promo Code 升級成正式帳號後，就能完整解鎖 **ConversationRelay** 與全球評審自由撥打！

---

## 步驟四：收到 Promo Code 後升級帳號與購買美國號碼（約 3 分鐘）

收到 USD $25 Promo Code 後，依以下步驟操作（**全程不扣真實費用**）：

1. 登入 Twilio Console，點擊頁面上方的 **Upgrade Project**（升級專案）。
2. 依畫面填寫基本地址與驗證資訊。
3. 進入付款／儲值步驟時：
   - 點選 **Use Promo / Redeem promo code**（若已是升級帳號，改從左側 **Billing → Add more funds → Redeem promo code** 進入）。
   - 貼上官方寄來的 USD $25 Promo Code 並套用。
   - **務必確認關閉 `Automatic Recharge`（自動加值）**，避免餘額用完自動扣款！
4. **購買 1 支美國（US）語音電話號碼**（月租僅約 USD $1.15/月，從 $25 額度扣除，一路維持到 2/16 評審期結束綽綽有餘）：
   - 左側選單 → **Phone Numbers → Manage → Buy a number**
   - Country 選 **United States (+1)**，Capabilities 勾選 **Voice**（可順便勾 SMS）
   - 挑一支好記的號碼並點擊 **Buy**。
5. **（等後端上線後再設定）綁定 Webhook**：
   - 進入 **Phone Numbers → Manage → Active numbers** → 點選剛剛買的號碼
   - 在 **Voice Configuration → A call comes in** 選擇 **Webhook**
   - 貼上我們部署好的正式網址：`https://<your-deployed-domain>/twiml`（HTTP POST）並儲存。

---

## 步驟五：同時準備 Google Gemini API Key（免費額度即可開發）

1. 前往 [Google AI Studio](https://aistudio.google.com/apikey) 建立一組免費 **Gemini API Key**。
2. 開發期間我們會把所有金鑰安全存放在專案本地的 `.env` 檔案中（已納入 `.gitignore`，絕不提交到公開 GitHub Repo）。

---

## 成本精算（確認 $25 額度撐完開發＋評審期）
- 美國 Twilio 號碼月租：`$1.15 / 月` × 3 個月 ≈ `$3.45`
- ConversationRelay + Inbound/Outbound 語音通話：每分鐘約 `$0.08 – $0.10`
- 剩餘約 `$21.55` 額度可供 **200+ 分鐘** 真實通話（含我們實測、錄製 Demo 影片、以及 2/4–2/16 所有評審撥打測試），**完全免費覆蓋到得獎公布日**！
