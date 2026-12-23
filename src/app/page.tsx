import Analyzer from "@/components/Analyzer";

export default function Home() {
  return (
    <main className="shell">
      <header className="masthead">
        <span className="brand-mark" aria-hidden>
          <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6l8-3z" />
            <path d="M9 12l2 2 4-4" />
          </svg>
        </span>
        <h1>هل هذا الإيميل احتيال؟</h1>
        <p className="tagline">انسخ الإيميل، الصقه تحت، واضغط «افحص». بنعطيك الجواب بثواني.</p>
      </header>

      <Analyzer />

      <footer className="foot">
        الفحص بيصير على جهازك، وما بنفتح ولا رابط. النتيجة مساعدة وليست ضمان ١٠٠٪.
      </footer>
    </main>
  );
}
