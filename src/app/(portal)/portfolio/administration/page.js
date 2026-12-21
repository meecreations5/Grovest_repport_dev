import AdminWorkspace from '@/components/financial-core/AdminWorkspace';
import FinancialDataCentre from '@/components/financial-core/FinancialDataCentre';
export default function PortfolioAdministration(){return <section className="grid gap-4"><AdminWorkspace/><details className="mx-4 mb-4"><summary className="cursor-pointer text-sm">Other confirmed transactions / existing tools</summary><FinancialDataCentre workspace="manual"/></details></section>;}
