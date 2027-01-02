import '@testing-library/jest-dom';
import { configure } from '@testing-library/react';

// Allow lazy-loaded route chunks to resolve reliably when test workers run concurrently.
configure({ asyncUtilTimeout: 5000 });
