import { z } from 'zod';

export const registerSchema = z.object({
    name : z.string().trim().min(2, 'Name cannot have less than 2 characters').max(100, 'Name cannot have more than 100 characters'),
    email : z.string().trim().email('Please provide a valid email address').transform((val) => val.toLowerCase()),
    password : z.string().trim().min(8, 'Password must be at least 8 characters long').max(72, 'Password cannot have more than 100 characters')
});

// z.object() - Defines the expecture request structure
// transform() - Transforms the input value to lowercase