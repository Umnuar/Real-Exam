import { useEffect, useState } from 'react';
import { Home } from './Home.tsx';
import { Review } from './Review.tsx';
import { Take } from './Take.tsx';
import { AiPage } from './AiPage.tsx';
import { Public, Publish } from './Library.tsx';
import { Result } from './Result.tsx';

export function App() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const f = () => { setHash(location.hash); scrollTo(0, 0); };
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  const [, page, id] = hash.split('/');
  if (page === 'soat' && id) return <Review key={id} id={id} />;
  if (page === 'lam' && id) return <Take key={id} id={id} />;
  if (page === 'ket-qua' && id) return <Result key={id} id={id} />;
  if (page === 'de' && id) return <Public key={id} id={id} />;
  if (page === 'dang' && id) return <Publish key={id} id={id} />;
  if (page === 'ai') return <AiPage />;
  return <Home />;
}
