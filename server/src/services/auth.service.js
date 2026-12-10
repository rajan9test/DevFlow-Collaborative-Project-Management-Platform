import bcrypt from 'bcrypt';
import { Prisma } from '@prisma/client';
import { prisma } from '../config/database.js';

const SALT_ROUNDS = 12; // For hashing, controls the hashing cost. Higher value means more secure but slower hashing.

export async function registerUser({ name, email, password }) {
    const findUser = await prisma.user.findUnique({ // Checks if the email already exists
        where: { email }
    });
    if(findUser){
        const error = new Error('An account with this email already exists');
        error.statusCode = 409;
        throw error;
    }

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS); // Converts plain-text password to hashed password
    try{
        const newUser = await prisma.user.create({ //Inserts the new user into the database
            data : { name, email, passwordHash},
            select : { id: true, name: true, email: true, createdAt: true, updatedAt: true } //Restricts the returned fields to only those specified, excluding sensitive information like passwordHash
        });
        return newUser;
    }
    catch(err){
        if(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002'){
            const error = new Error('An account with this email already exists');
            error.statusCode = 409;
            throw error;
        }
        throw err;
    }
}

//P2002 - Prisma error code indicating a unique constraint violation, which in this context means that the email is already in use.
// 409 - HTTP status code for Conflict, used here to indicate that the request could not be completed due to a conflict with the current state of the resource (i.e., the email already exists).