import type { GetServerSideProps } from "next";
export const getServerSideProps: GetServerSideProps = async () => ({ redirect: { destination: "/utilita/indici", permanent: false } });
export default function IndiciRedirect() { return null; }
