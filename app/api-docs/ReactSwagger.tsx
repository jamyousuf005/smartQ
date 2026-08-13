'use client';

import { useEffect } from 'react';
import SwaggerUI from 'swagger-ui-react';
import 'swagger-ui-react/swagger-ui.css';

type Props = {
  spec: Record<string, any>;
};

function ReactSwagger({ spec }: Props) {
  useEffect(() => {
    // Suppress third-party legacy React lifecycle warnings emitted by swagger-ui-react internal components (e.g. ParameterRow)
    const originalWarn = console.warn;
    const originalError = console.error;

    console.warn = (...args: any[]) => {
      if (typeof args[0] === 'string' && args[0].includes('UNSAFE_componentWillReceiveProps')) {
        return;
      }
      originalWarn(...args);
    };

    console.error = (...args: any[]) => {
      if (typeof args[0] === 'string' && args[0].includes('UNSAFE_componentWillReceiveProps')) {
        return;
      }
      originalError(...args);
    };

    return () => {
      console.warn = originalWarn;
      console.error = originalError;
    };
  }, []);

  return <SwaggerUI spec={spec} />;
}

export default ReactSwagger;
