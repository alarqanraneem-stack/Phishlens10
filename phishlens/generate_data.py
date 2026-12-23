from pathlib import Path
import csv, random

PHISH = [
("Action required: mailbox suspended", "Your mailbox will be suspended today. Verify your account password immediately at {url}. Failure to act will block access."),
("Unusual sign-in detected", "We detected an unusual sign-in. Confirm your login credentials within 24 hours to restore access: {url}."),
("Payment verification pending", "Your payment is on hold. Review your bank details and credit card information now: {url}."),
("Delivery address problem", "Your parcel cannot be delivered until you confirm your account details. Open {url} and act now."),
("Final warning: account access", "Final warning. Your account is at risk. Sign in immediately and verify your password: {url}."),
("Shared document waiting", "A protected document is waiting. Login credentials are required to view it: {url}."),
("Payroll review required", "Your payroll profile is incomplete. Confirm your bank details today: {url}."),
("Security alert: password expired", "Your password expired. Use the secure verification page within 24 hours: {url}."),
]
LEGIT = [
("Your weekly service summary", "Hello, your weekly summary is ready. You can review it whenever convenient in the account portal. No action is required."),
("Receipt for your recent purchase", "Thank you for your purchase. This message is your receipt. Keep it for your records; contact support through the official app if needed."),
("Library opening hours", "The library will open at the usual time on Monday. This is an informational notice and no response is required."),
("Meeting notes are available", "The notes from today's meeting are attached in the shared workspace. Please review them when you have time."),
("Your subscription preferences", "Your notification preferences were updated successfully. You can change them later from settings in the application."),
("Monthly account statement", "Your monthly statement is ready in the official mobile application. We will never ask you to send your password by email."),
("Community event reminder", "A reminder that the community event begins next week. Please see the event details in the member portal."),
("Course materials published", "The instructor published new course materials. Sign in using your normal bookmark if you wish to view them."),
]
PHISH_URLS = [
"http://192.0.2.44/login", "http://xn--paypa1-4ve.example.test/account",
"http://secure.account.verify.example.test.login.example.test/auth",
"http://trusted.example.test@evil.example.test/login", "https://bit.ly/example-training",
"https://accounts.example.test/verify", "http://delivery-check.example.test/update",
]
LEGIT_URLS = ["https://portal.example.com/help", "https://library.example.com/events",
              "https://courses.example.com/materials", "https://shop.example.com/receipt",
              "https://www.example.com/help", "https://www.example.org/news",
              "http://events.example.com/calendar", "www.example.net/account/settings"]
# Real legitimate mail links to things too. Without these, every training link sits in a
# phishing message and the model learns "any link means phishing".
LEGIT_LINK_PHRASES = [
    " More details: {url}", " You can also view it online at {url}.", " Help center: {url}",
    " See {url} for more information.", " Visit {url} any time.", " Read more at {url}",
]

def main():
    random.seed(2026)
    rows = []
    for label, templates, urls, prefix in [
        ("phishing", PHISH, PHISH_URLS, "phish"),
        ("legitimate", LEGIT, LEGIT_URLS, "legit")
    ]:
        for campaign in range(20):
            template = templates[campaign % len(templates)]
            campaign_id = f"{prefix}_{campaign:02d}"
            for j in range(12):
                url = urls[(campaign + j) % len(urls)]
                subject, body = template
                subject = subject if j % 2 == 0 else subject + " — reference " + str(j + 1)
                body = body.format(url=url)
                if label == "legitimate" and j % 4 != 3:  # about 3 of every 4 safe messages carry a safe link
                    body += LEGIT_LINK_PHRASES[(campaign + j) % len(LEGIT_LINK_PHRASES)].format(url=url)
                if label == "phishing" and j % 3 == 0:
                    sender = "Support Team <alerts@service-check.example.test>"
                    reply = "helpdesk@external-mail.example.test"
                elif label == "phishing":
                    sender = "Account Team <notice@account-alert.example.test>"
                    reply = ""
                else:
                    sender = "Service Desk <updates@example.com>"
                    reply = ""
                # A subset of phishing samples includes visible-text mismatch.
                html = ""
                if label == "phishing" and j % 4 == 0:
                    html = f'<p>Review your account</p><a href="{url}">https://secure.example.com</a>'
                rows.append({
                    "subject": subject, "body": body, "html": html,
                    "from": sender, "reply_to": reply, "return_path": "",
                    "label": label, "campaign": campaign_id
                })
    random.shuffle(rows)
    out = Path("data/processed/messages.csv")
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        writer.writerows(rows)
    print(f"Generated {len(rows)} synthetic messages at {out}")

if __name__ == "__main__":
    main()
