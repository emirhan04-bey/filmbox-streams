const fs = require("fs");
const puppeteer = require("puppeteer-extra");
const StealthPlugin = require("puppeteer-extra-plugin-stealth");
puppeteer.use(StealthPlugin());

const SITES = [
  { name: "Dizibox", base: "https://www.dizibox.plus", search: (q) => `https://www.dizibox.plus/?s=${encodeURIComponent(q)}` },
  { name: "YabanciDizi", base: "https://www.yabancidizi.tv", search: (q) => `https://www.yabancidizi.tv/arama?q=${encodeURIComponent(q)}` },
  { name: "HDCehennemi", base: "https://www.hdfilmcehennemi.is", search: (q) => `https://www.hdfilmcehennemi.is/?s=${encodeURIComponent(q)}` }
];

const QUERIES = ["Weak Hero", "Mr. Robot", "Breaking Bad", "Recep İvedik 8", "Harry Potter"];

async function scrapeSite(browser, site, query) {
  const page = await browser.newPage();
  try {
    await page.goto(site.search(query), { waitUntil: "networkidle2", timeout: 45000 });
    await page.waitForTimeout(2000);
    const links = await page.evaluate(() => {
      const out = [];
      document.querySelectorAll("a").forEach(a => {
        const href = a.href;
        if (href && (href.includes("/dizi/") || href.includes("/film/") || href.includes("/bolum/") || href.includes("/watch/"))) {
          out.push({ href, text: (a.innerText || "").trim() });
        }
      });
      return out.slice(0, 8);
    });
    const result = [];
    for (const l of links) {
      await page.goto(l.href, { waitUntil: "networkidle2", timeout: 45000 });
      await page.waitForTimeout(1500);
      const streams = await page.evaluate(() => {
        const out = [];
        document.querySelectorAll("iframe").forEach(f => {
          const src = f.src || f.dataset.src;
          if (src && !src.includes("ads") && !src.includes("doubleclick") && !src.includes("google")) out.push(src);
        });
        const html = document.documentElement.innerHTML;
        const m = html.match(/https?:\/\/[^"'\s]+\.m3u8[^"'\s]*/g);
        if (m) m.forEach(u => out.push(u));
        return [...new Set(out)].slice(0, 6);
      });
      result.push({ query, page: l.href, title: l.text, streams });
    }
    return result;
  } catch (e) {
    console.log("Hata", site.name, query, e.message);
    return [];
  } finally {
    await page.close();
  }
}

function norm(s){ return s.toLowerCase().replace(/[^a-z0-9]+/g,"_").replace(/^_|_$/g,""); }

async function main() {
  let db = {};
  if (fs.existsSync("streams.json")) {
    try { db = JSON.parse(fs.readFileSync("streams.json", "utf8")); } catch {}
  }
  const browser = await puppeteer.launch({
    headless: "new",
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-blink-features=AutomationControlled"]
  });
  for (const q of QUERIES) {
    const key = norm(q);
    for (const site of SITES) {
      console.log("Taranıyor:", site.name, q);
      const res = await scrapeSite(browser, site, q);
      if (res.length) db[key] = (db[key] || []).concat(res).slice(0, 40);
    }
  }
  await browser.close();
  fs.writeFileSync("streams.json", JSON.stringify(db, null, 2));
  console.log("Bitti. Kayıt:", Object.keys(db).length);
}

main().catch(e => { console.error(e); process.exit(1); });
