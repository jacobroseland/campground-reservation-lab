import { createFileRoute, Link } from '@tanstack/react-router'

export const Route = createFileRoute('/')({
  component: Home,
})

function Home() {
  return (
    <>
      <h1>Welcome to Pinecrest Hollow</h1>
      <p>
        <Link to="/sites">Browse campsites</Link>
      </p>
    </>
  )
}
