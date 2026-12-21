import {redirect} from 'next/navigation';
export default async function EditPage({params}){const {reportId}=await params;redirect('/reports/'+reportId);}
