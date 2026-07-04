import React from 'react';
import type { WebSource } from '../../../types/source';

interface WebReaderProps {
  source: WebSource;
}

export const WebReader: React.FC<WebReaderProps> = ({ source }) => {
  // Generate dummy article text depending on the title
  const getArticleContent = () => {
    const title = source.title.toLowerCase();
    if (title.includes('react')) {
      return (
        <>
          <p style={{ marginBottom: '1.5rem', fontSize: '1.125rem', fontWeight: 500 }}>
            React 19 introduces major improvements for building interactive interfaces, with a key focus on Actions and Concurrent features.
          </p>
          <h3 style={{ fontSize: '1.25rem', margin: '1.5rem 0 1rem', fontFamily: 'var(--font-serif)' }}>Understanding Actions</h3>
          <p style={{ marginBottom: '1rem' }}>
            A common use case in React apps is to perform a data mutation and then update state in response. For example, when a user submits a form to change their name, you make an API request, and then handle the response.
          </p>
          <p style={{ marginBottom: '1rem' }}>
            In React 19, we are adding support for using async functions in Transitions to handle pending states, errors, and sequential updates automatically.
          </p>
          <h3 style={{ fontSize: '1.25rem', margin: '1.5rem 0 1rem', fontFamily: 'var(--font-serif)' }}>useTransition for Async Mutations</h3>
          <p style={{ marginBottom: '1rem' }}>
            For example, you can use <code>useTransition</code> to handle the pending state for you automatically:
          </p>
          <pre style={{
            padding: '1rem',
            background: 'rgba(0,0,0,0.03)',
            borderRadius: '6px',
            fontFamily: 'var(--font-mono)',
            fontSize: '0.8rem',
            overflowX: 'auto',
            marginBottom: '1rem'
          }}>
{`const [isPending, startTransition] = useTransition();

const handleSubmit = () => {
  startTransition(async () => {
    const error = await updateName(name);
    if (error) {
      setError(error);
      return;
    }
    redirect("/profile");
  });
};`}
          </pre>
          <p>
            The async Transition will immediately set the <code>isPending</code> state to true, make the async request, and set <code>isPending</code> to false once the mutation completes. This keeps the UI responsive and interactive during data mutations.
          </p>
        </>
      );
    }

    // Default Web article text
    return (
      <>
        <p style={{ marginBottom: '1.5rem', fontSize: '1.125rem', fontWeight: 500 }}>
          Article sourced from <strong>{source.domain}</strong>. Automatically indexed and cleaned of boilerplate menus by LearnOS.
        </p>
        <h3 style={{ fontSize: '1.25rem', margin: '1.5rem 0 1rem', fontFamily: 'var(--font-serif)' }}>Executive Summary</h3>
        <p style={{ marginBottom: '1rem' }}>
          This document describes the implementation details of the topic <em>"{source.title}"</em>. In this analysis, we evaluate the foundational patterns, discuss their implementation complexities, and summarize practical recommendations.
        </p>
        <p style={{ marginBottom: '1rem' }}>
          By parsing the raw HTML content, the LearnOS Agent extracted this clean readable text. All script nodes, sidebars, advertisement banners, and external tracking frames were stripped out to ensure maximum reading comprehension.
        </p>
        <h3 style={{ fontSize: '1.25rem', margin: '1.5rem 0 1rem', fontFamily: 'var(--font-serif)' }}>Key References</h3>
        <p>
          Readers are encouraged to cross-reference these points with the primary citations and the agent summaries projected in the right-side chat panel.
        </p>
      </>
    );
  };

  return (
    <div style={{
      height: '100%',
      background: 'var(--vellum-bg)',
      color: 'var(--ink-charcoal)',
      border: 'var(--crystal-border)',
      borderRadius: '8px',
      padding: '2.5rem',
      overflowY: 'auto',
      display: 'flex',
      flexDirection: 'column',
      gap: '1.5rem'
    }}>
      {/* Web Header Info */}
      <header style={{
        borderBottom: '1px solid rgba(0,0,0,0.08)',
        paddingBottom: '1.5rem',
        fontFamily: 'var(--font-base)'
      }}>
        <div style={{
          display: 'inline-block',
          background: 'rgba(0,0,0,0.05)',
          padding: '0.2rem 0.5rem',
          borderRadius: '4px',
          fontSize: '0.75rem',
          fontFamily: 'var(--font-mono)',
          marginBottom: '0.75rem'
        }}>
          {source.domain.toUpperCase()}
        </div>
        <h1 style={{
          fontSize: '1.75rem',
          fontWeight: 600,
          fontFamily: 'var(--font-serif)',
          lineHeight: '1.3',
          margin: 0,
          color: 'var(--ink-charcoal)'
        }}>
          {source.title}
        </h1>
        <div style={{
          fontSize: '0.8rem',
          color: 'var(--text-tertiary)',
          marginTop: '0.5rem',
          fontFamily: 'var(--font-mono)'
        }}>
          SOURCE URL: <a href={source.url} target="_blank" rel="noopener noreferrer" style={{ color: 'inherit' }}>{source.url}</a>
        </div>
      </header>

      {/* Main Content Article */}
      <article style={{
        fontFamily: 'var(--font-serif)',
        lineHeight: '1.8',
        fontSize: '1.025rem',
        maxWidth: 'var(--max-width-academic)',
        margin: '0 auto',
        width: '100%'
      }}>
        {getArticleContent()}
      </article>
    </div>
  );
};
