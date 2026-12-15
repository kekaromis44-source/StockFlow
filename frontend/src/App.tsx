function App() {
  return (
    <main className="shell">
      <section className="panel" aria-labelledby="title">
        <span className="eyebrow">StockFlow</span>
        <h1 id="title">Inventory management, built for clarity.</h1>
        <p>
          Phase 1 foundation is in place. The application shell, authentication,
          and inventory modules arrive in the next phases.
        </p>
        <div className="status">
          <span className="dot" aria-hidden="true" />
          Environment check in progress
        </div>
      </section>
    </main>
  );
}

export default App;
