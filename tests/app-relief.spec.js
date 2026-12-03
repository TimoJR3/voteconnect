const { test, expect } = require("@playwright/test");
test.use({ launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } });

const routes = {
  "Район": { "Лента": ["feed"], "События": ["calendar"] },
  "Решения": { "Бюджет": ["budget"], "Карта согласия": ["consensus"], "Инициативы": ["initiatives"], "Опросы": ["polls"] },
  "Выборы": { "Компас": ["compass", "compass/retake"], "Кандидаты": ["candidates", "candidate/sokolova"], "Обещания": ["promises"], "Группы и дебаты": ["groups", "group/g-eco"] },
  "Помощник": { "Помощник": ["assistant"], "Академия": ["academy", "lesson/m1"] },
  "Профиль": { "Профиль": ["profile"], "Администрация": ["admin"], "Отчёт для совета": ["report"], "Кабинет кандидата": ["cabinet"] }
};

test("На компьютере в шапке пять разделов, на телефоне пять вкладок", async ({ page }) => {
  await page.goto("/app.html?demo=1#/feed");
  await expect(page.locator("header #nav a")).toHaveText(Object.keys(routes));
  await expect(page.locator("#nav")).toBeVisible();
  await expect(page.locator("#tabbar")).toBeHidden();
  await expect(page.locator("#sidebar")).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator("#nav")).toBeHidden();
  await expect(page.locator("#tabbar")).toBeVisible();
  await expect(page.locator("#tabbar a")).toHaveText(Object.keys(routes));
  await page.getByRole("navigation", { name: "Разделы приложения" }).getByRole("link", { name: "Решения" }).click();
  await expect(page.locator('#tabbar [aria-current="page"]')).toHaveText("Решения");
});

test("Основные и вложенные маршруты выделяют раздел и подвкладку", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/app.html?demo=1");
  for (const [section, tabs] of Object.entries(routes)) {
    for (const [tab, hashes] of Object.entries(tabs)) {
      for (const hash of hashes) {
        await page.evaluate(route => { location.hash = "#/" + route; }, hash);
        await expect(page.locator('#nav [aria-current="page"]')).toHaveText(section);
        await expect(page.locator('#subnav [aria-current="page"]')).toHaveText(tab);
        await expect(page.locator("#main h1")).toBeVisible();
      }
    }
  }
});

test("Кнопка проекта и маяк на WebGL-карте обновляют один кошелёк", async ({ page }) => {
  await page.goto("/app.html?demo=1#/budget");
  const meter = page.locator("#pbMeter .purse-value");
  await expect(meter).toHaveText("15");
  await page.locator("[data-pick-pb=b1]").click();
  await expect(meter).toHaveText("13,2");

  const scene = page.locator("#budget-map[data-relief-source=osm]");
  await expect(scene.locator("canvas")).toBeVisible();
  const pin = scene.locator(".tag.is-on").first();
  await expect(pin).toBeVisible();
  const id = await pin.getAttribute("data-id");
  const row = page.locator(`[data-pick-pb=${id}]`);
  const initial = await row.getAttribute("aria-pressed");
  const tag = await pin.boundingBox();
  // The beacon tip is on the canvas just below its projected label.
  await page.mouse.click(tag.x + tag.width / 2, tag.y + tag.height + 8);
  await expect(row).toHaveAttribute("aria-pressed", initial === "true" ? "false" : "true");
  await expect(meter).not.toHaveText("13,2");
});

test("Выбор освещения Ак-Гёля запускает предпросмотр, а возврат сохраняет выбор", async ({ page }) => {
  await page.goto("/app.html?demo=1#/budget");
  const map = page.locator("#budget-map[data-relief-source=osm]");
  await expect(map.locator("canvas")).toBeVisible();
  await page.locator("[data-pick-pb=b3]").click();
  await expect(page.locator("#pbMeter .purse-value")).toHaveText("10,8");
  await expect(map).toHaveAttribute("data-preview", "b3");
  await expect(map.getByText("Освещение у Ак-Гёля", { exact: true })).toBeVisible();
  await expect(map.locator(".relief-labels")).toBeHidden();
  await map.getByRole("button", { name: "Общий план" }).click();
  await expect(map).not.toHaveAttribute("data-preview", "b3");
  await expect(page.locator("[data-pick-pb=b3]")).toHaveAttribute("aria-pressed", "true");
});

test("При сокращённом движении проект автобуса показывает крупный план на SVG", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/app.html?demo=1#/budget");
  const map = page.locator("#budget-map[data-relief-source=svg]");
  const svg = map.locator(".budget-svg > svg");
  await expect(svg).toBeVisible();
  const overview = await svg.getAttribute("viewBox");
  await page.locator("[data-pick-pb=b2]").click();
  await expect(map).toHaveAttribute("data-preview", "b2");
  await expect(svg).not.toHaveAttribute("viewBox", overview);
  await expect(map.locator("canvas")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(svg).toHaveAttribute("viewBox", overview);
  await expect(page.locator("#pbMeter .purse-value")).toHaveText("11,6");
});
