import { useEffect } from 'react';
import { useRouteError } from 'react-router-dom';
import { ReloadButton, secondaryBtn, StatusPage } from './StatusPage';

// A deploy replaces hashed chunks: a tab opened before it fails to load the old lazy page file.
export const isChunkLoadError = (e: unknown) =>
  e instanceof Error && /dynamically imported module|Importing a module script failed|error loading dynamically imported/i.test(e.message);

/** Router `errorElement`: the raw error goes to the console only. */
export function ErrorPage() {
  const error = useRouteError();
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <StatusPage
      fullScreen
      kind={isChunkLoadError(error) ? 'update' : 'error'}
      actions={
        <>
          <ReloadButton />
          <a href="/" className={secondaryBtn}>
            처음 화면으로
          </a>
        </>
      }
    />
  );
}
