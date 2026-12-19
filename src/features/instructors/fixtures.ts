import { weekly, type Roster, type Category } from './resources'
const id = (n:number)=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
// Create fictional resources for local examples and tests.
export function demoRoster(from:string):Roster {
  const instructors = ['Asha','Dev','Mira','Kabir','Nila','Rohan','Tara','Kiran','Jaya','Ali'].map((name,i)=>({
    id:id(i+1),name:name+' Demo',phone:'000000000'+i,active:true,
    qualifications:(i<5?['car']:i<8?['car','scooter']:['scooter']) as Category[],
    preferences:i%2?'Evening':'Morning',experienceYears:i+1,hourlyRatePaise:30000+i*1000
  }))
  return {instructors,leaves:[],shifts:instructors.flatMap((p,i)=>weekly(p.id,from,[1,2,3,4,5,6],i%2?'13:00':'06:00',i%2?'20:00':'13:00')),
    vehicles:Array.from({length:18},(_,i)=>({id:id(101+i),registration:'DEMO-'+(101+i),model:i<12?'Swift':'Activa',
      vehicleType:i<12?'car':'scooter',dualControl:i<12,odometer:3000+i*250,status:'available',insurance:'Demo policy '+i,
      insuranceExpiresOn:'2027-07-01',documentExpiresOn:'2027-10-01',serviceDueOn:'2027-02-01',serviceDueKm:8000}))}
}
export const demoEnrollment = {id:id(300),studentId:id(301),course:'Car + Licence',pricePaise:1050000}
