import bcrypt from 'bcrypt'
import { HttpError } from '../http/errors.js'

const BCRYPT_COST=12
export async function hashPassword(password:string):Promise<string>{
  if(Buffer.byteLength(password,'utf8')>72)throw new HttpError(422,'PASSWORD_TOO_LONG','Password must be at most 72 UTF-8 bytes.')
  return bcrypt.hash(password,BCRYPT_COST)
}
export async function verifyPassword(password:string,hash:string):Promise<boolean>{
  if(Buffer.byteLength(password,'utf8')>72)return false
  return bcrypt.compare(password,hash)
}
