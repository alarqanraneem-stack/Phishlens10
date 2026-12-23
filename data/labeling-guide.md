# PhishLens data labeling guide

## Labels
- `phishing`: a deceptive message that impersonates a trusted party, pressures the recipient, or attempts to obtain credentials, payment data, or other sensitive information through a fraudulent action.
- `legitimate`: an authentic informational or transactional message that does not attempt deceptive credential/payment collection.
- `unsure`: evidence is insufficient or contradictory. `unsure` examples are excluded from the first binary training run and should be reviewed separately.

## Tricky cases
- A genuine password-reset notification is not automatically phishing. Check sender context, wording, and whether it asks the recipient to disclose a password.
- A genuine delivery update is not automatically phishing. A delivery message that demands card details through an unrelated destination is suspicious.
- Urgency alone is not proof. It is one signal, not a verdict.
- A link is not safe merely because its visible text looks familiar.

## Dataset policy
The included dataset is synthetic, generated locally by `python -m phishlens.generate_data`. It uses reserved training/example domains and documentation IP ranges. It is for software testing and learning, not production threat intelligence. No real inbox data is included.
