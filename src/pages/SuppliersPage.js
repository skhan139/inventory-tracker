import React, { useState } from 'react';
import './SuppliersPage.css';

const suppliers = [
  ['Paramount Games', 'Gaming Products', 'https://www.paramountgames.us', '(800) 282-5766', 'csteam@paramountgames.us'],
  ['Bonanza', 'Gaming Products', 'https://www.bonanzapress.com/index.php', '(800) 233-0008'],
  ['Muncie Novelty', 'Gaming Products', 'https://www.muncienovelty.com/cms/', '800-428-8640', 'info@muncienovelty.com'],
  ["Marty's Bingo Supply", 'Bingo Supply', 'https://www.martysbingo.com', '(814) 592-2432'],
  ['Coins Unlimited', 'Coin Boards', 'https://www.facebook.com/coinboardmechanicsburg/'],
  ['Coin Club International', 'Coin Boards', 'https://www.coinclubinternational.com'],
].map(([name, category, website, phone, email]) => ({
  name, category, website, phone, email,
  domain: new URL(website).hostname.replace(/^www\./, ''),
}));

const categories = [...new Set(suppliers.map(({ category }) => category))];

export default function SuppliersPage() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const term = query.trim().toLowerCase();
  const results = suppliers.filter((supplier) =>
    (!category || supplier.category === category) &&
    [supplier.name, supplier.email, supplier.domain].some(
      (field) => field?.toLowerCase().includes(term),
    ),
  );

  return (
    <main className="suppliers-page">
      <div className="suppliers-shell">
        <header className="suppliers-hero">
          <p>K&amp;M Sales</p>
          <h1>Supplier Directory</h1>
        </header>

        <div className="suppliers-toolbar">
          <label>
            Search suppliers
            <input type="search" placeholder="Name, email, or website" value={query}
              onChange={(event) => setQuery(event.target.value)} />
          </label>
          <label>
            Category
            <select value={category} onChange={(event) => setCategory(event.target.value)}>
              <option value="">All categories</option>
              {categories.map((item) => <option key={item}>{item}</option>)}
            </select>
          </label>
        </div>

        <p className="suppliers-count" role="status">
          {results.length === 0 ? 'No matching suppliers.' :
            `${results.length} ${results.length === 1 ? 'supplier' : 'suppliers'}`}
        </p>

        {results.length ? (
          <section className="suppliers-grid" aria-label="Supplier results">
            {results.map(({ name, category, phone, email, website, domain }) => (
              <article key={name} className="suppliers-card">
                <header>
                  <p className="suppliers-category">{category}</p>
                  <h2>{name}</h2>
                </header>
                <dl>
                  <div>
                    <dt>Phone</dt>
                    <dd>{phone ? <a href={`tel:${phone.replace(/\D/g, '')}`}>{phone}</a> : 'Not listed'}</dd>
                  </div>
                  <div>
                    <dt>Email</dt>
                    <dd>{email ? <a href={`mailto:${email}`}>{email}</a> : 'Not listed'}</dd>
                  </div>
                </dl>
                <a className="suppliers-website" href={website} target="_blank" rel="noopener noreferrer"
                  aria-label={`Visit ${name} at ${domain} (opens in a new tab)`}>
                  <span>{domain}</span>
                  <span aria-hidden="true">↗</span>
                </a>
              </article>
            ))}
          </section>
        ) : (
          <button className="suppliers-reset" type="button" onClick={() => {
            setQuery('');
            setCategory('');
          }}>
            Clear filters
          </button>
        )}
      </div>
    </main>
  );
}
