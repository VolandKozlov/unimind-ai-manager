const CONTACT_EMAIL = "pro.gold.08.17@gmail.com";

function htmlPage(title: string, content: string): Response {
	return new Response(
		`<!doctype html>
<html lang="ru">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title} — UN / Instagram AI Agent</title>
    <style>
      :root { color-scheme: light; font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #182230; background: #f5f7fb; }
      * { box-sizing: border-box; }
      body { margin: 0; line-height: 1.6; }
      main { width: min(100% - 32px, 780px); margin: 0 auto; padding: 48px 0; }
      article { background: #fff; border: 1px solid #e3e8f0; border-radius: 18px; box-shadow: 0 12px 32px rgba(24, 34, 48, .08); overflow: hidden; }
      header { padding: 36px 40px 28px; color: #fff; background: linear-gradient(135deg, #34266f, #7a3fa3); }
      .brand { margin: 0 0 8px; font-size: .9rem; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; opacity: .9; }
      h1 { margin: 0; font-size: clamp(1.9rem, 6vw, 2.7rem); line-height: 1.15; }
      .content { padding: 32px 40px 40px; }
      h2 { margin: 30px 0 10px; font-size: 1.2rem; color: #34266f; }
      h2:first-child { margin-top: 0; }
      p, li { font-size: 1rem; }
      p { margin: 0 0 16px; }
      ul, ol { margin: 0 0 16px; padding-left: 24px; }
      .notice { padding: 16px 18px; border-left: 4px solid #7a3fa3; border-radius: 8px; background: #f5f0fb; }
      .contact { font-weight: 700; overflow-wrap: anywhere; }
      footer { padding: 18px 40px; color: #5e6b7c; background: #f8fafc; font-size: .9rem; }
      @media (max-width: 600px) { main { width: min(100% - 20px, 780px); padding: 20px 0; } header, .content { padding: 26px 22px; } footer { padding: 16px 22px; } }
    </style>
  </head>
  <body>
    <main>${content}</main>
  </body>
</html>`,
		{ headers: { "Content-Type": "text/html; charset=UTF-8" } },
	);
}

export function privacyPage(): Response {
	return htmlPage(
		"Privacy Policy",
		`<article>
  <header><p class="brand">UN / Instagram AI Agent</p><h1>Privacy Policy</h1></header>
  <div class="content">
    <h2>О приложении</h2>
    <p>UN / Instagram AI Agent используется для автоматической обработки сообщений Instagram Direct и подготовки ответов на них.</p>
    <h2>Какие данные могут обрабатываться</h2>
    <p>Приложение может обрабатывать Instagram user ID, текст сообщений и историю переписки.</p>
    <h2>Для чего используются данные</h2>
    <p>Данные используются только для формирования ответов и сохранения контекста диалога. Для генерации ответа данные могут обрабатываться через OpenAI API.</p>
    <h2>Хранение и передача данных</h2>
    <p>История переписки хранится в Cloudflare D1. Мы не продаём персональные данные третьим лицам.</p>
    <h2>Удаление данных</h2>
    <p>Пользователь может запросить удаление своей истории переписки. Подробные инструкции доступны на странице <a href="/data-deletion">удаления данных</a>.</p>
    <h2>Контакты</h2>
    <p class="notice">Для вопросов о конфиденциальности и удаления данных напишите: <span class="contact">${CONTACT_EMAIL}</span></p>
  </div>
  <footer>UN / Instagram AI Agent</footer>
</article>`,
	);
}

export function dataDeletionPage(): Response {
	return htmlPage(
		"Data Deletion",
		`<article>
  <header><p class="brand">UN / Instagram AI Agent</p><h1>Удаление данных</h1></header>
  <div class="content">
    <p>Вы можете запросить удаление данных, связанных с вашим диалогом в Instagram Direct с приложением UN / Instagram AI Agent.</p>
    <h2>Как отправить запрос</h2>
    <ol>
      <li>Напишите на <span class="contact">${CONTACT_EMAIL}</span>.</li>
      <li>Укажите тему письма: «Data deletion request».</li>
      <li>Добавьте Instagram username или другой идентификатор, который поможет найти ваш диалог.</li>
    </ol>
    <h2>Что будет удалено</h2>
    <p>После проверки запроса будет удалена сохранённая история переписки и связанный с ней контекст диалога, хранящиеся в Cloudflare D1.</p>
    <h2>Нужна помощь?</h2>
    <p class="notice">По вопросам о запросе на удаление данных используйте тот же контакт: <span class="contact">${CONTACT_EMAIL}</span></p>
  </div>
  <footer>UN / Instagram AI Agent</footer>
</article>`,
	);
}
