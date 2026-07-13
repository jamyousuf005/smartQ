import { getApiDocs } from '@/lib/swagger';
import ReactSwagger from './ReactSwagger';

export const metadata = {
  title: 'API Documentation - Swagger UI',
};

export default async function IndexPage() {
  const spec = await getApiDocs();
  return (
    <section className="container mx-auto p-4">
      <h1 className="text-2xl font-bold mb-4">API Documentation</h1>
      <div className="bg-white rounded shadow">
        <ReactSwagger spec={spec} />
      </div>
    </section>
  );
}
