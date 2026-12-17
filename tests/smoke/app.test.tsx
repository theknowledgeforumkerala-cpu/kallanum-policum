import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { App } from '@/app/App';

describe('App smoke test', () => {
  it('renders the Malayalam game title', () => {
    render(<App />);
    expect(screen.getByText('കള്ളനും പോലീസും')).toBeInTheDocument();
  });
});
