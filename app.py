import streamlit as st
from phishlens.parser import parse_eml_bytes, normalize_record, MAX_MESSAGE_BYTES
from phishlens.model import load_model
from phishlens.combine import analyze_message

st.set_page_config(page_title="PhishLens", page_icon="🛡️", layout="wide")
st.title("🛡️ PhishLens")
st.caption("Passive offline phishing email analyzer — links are never opened or resolved.")
st.warning("Use only sample or authorized emails. This tool does not guarantee that a message is safe.")
mode = st.radio("Input type", ["Paste email text", "Upload .eml"], horizontal=True)
message = None
if mode == "Paste email text":
    raw_text = st.text_area("Paste complete email source (headers + body)", height=260)
    if st.button("Analyze pasted email", type="primary", disabled=not raw_text.strip()):
        try:
            message = parse_eml_bytes(raw_text.encode("utf-8"))
        except Exception as exc:
            st.error(str(exc))
else:
    uploaded = st.file_uploader("Choose an .eml file", type=["eml"])
    if uploaded and st.button("Analyze uploaded email", type="primary"):
        if uploaded.size > MAX_MESSAGE_BYTES:
            st.error("File is too large (maximum 1 MB).")
        else:
            try:
                message = parse_eml_bytes(uploaded.getvalue())
            except Exception as exc:
                st.error(str(exc))

if message is not None:
    try:
        result = analyze_message(message, model=load_model())
        c1, c2, c3 = st.columns(3)
        c1.metric("Verdict", result["verdict"])
        c2.metric("Risk score", f'{result["risk_score"]}/100')
        c3.metric("Model phishing probability", f'{result["model_probability"]:.1%}')
        st.subheader("Evidence")
        if result["rules_fired"]:
            for item in result["rules_fired"]:
                st.write(f"**{item['id']}** — {item['description']}")
                st.caption(f"Evidence: {item['evidence']}")
        else:
            st.write("No configured rules fired.")
        st.subheader("Words influencing the model")
        st.write(", ".join(x["term"] for x in result["contributing_words"]) or "No positive terms extracted.")
        st.subheader("Defanged links")
        for item in result["links"]:
            st.code(item["defanged_url"] or "(empty)")
        with st.expander("Parsed message text (shown as text, not HTML)"):
            st.text(message.get("body", "")[:10000])
    except FileNotFoundError:
        st.error("Model not trained yet. Run `python -m phishlens.cli train` in the project terminal.")
