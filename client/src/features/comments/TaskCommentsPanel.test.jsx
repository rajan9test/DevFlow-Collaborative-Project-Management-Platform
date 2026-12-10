import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import TaskCommentsPanel from './TaskCommentsPanel.jsx';
import { createTaskComment, deleteTaskComment, editTaskComment, listTaskComments } from './api.js';

vi.mock('./api.js',()=>({
  createTaskComment:vi.fn(),deleteTaskComment:vi.fn(),editTaskComment:vi.fn(),listTaskComments:vi.fn(),
}));

const page={
  data:{
    items:[{
      id:'comment-1',taskId:'task-1',authorId:'user-1',content:'Initial comment',
      createdAt:'2026-12-10T10:00:00.000Z',editedAt:null,deletedAt:null,
      author:{id:'user-1',name:'Rajan'},
    }],
    pagination:{page:1,limit:20,total:1,totalPages:1,hasNextPage:false,hasPrevPage:false},
  },
};
beforeEach(()=>{
  vi.clearAllMocks();
  listTaskComments.mockResolvedValue(page);
  createTaskComment.mockResolvedValue({success:true});
  editTaskComment.mockResolvedValue({success:true});
  deleteTaskComment.mockResolvedValue({success:true});
});

describe('TaskCommentsPanel',()=>{
  it('loads comments from the API and posts a new comment',async()=>{
    const user=userEvent.setup();
    render(<TaskCommentsPanel taskId="task-1" currentUserId="user-1"/>);
    expect(await screen.findByText('Initial comment')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Write a comment'),'A new update');
    await user.click(screen.getByRole('button',{name:'Post comment'}));
    await waitFor(()=>expect(createTaskComment).toHaveBeenCalledWith('task-1','A new update'));
    expect(listTaskComments).toHaveBeenCalled();
  });

  it('allows the author to edit their own comment',async()=>{
    const user=userEvent.setup();
    render(<TaskCommentsPanel taskId="task-1" currentUserId="user-1"/>);
    await screen.findByText('Initial comment');
    await user.click(screen.getByRole('button',{name:'Edit'}));
    const editor=screen.getByDisplayValue('Initial comment');
    await user.clear(editor);
    await user.type(editor,'Edited comment');
    await user.click(screen.getByRole('button',{name:'Save'}));
    await waitFor(()=>expect(editTaskComment).toHaveBeenCalledWith('comment-1','Edited comment'));
  });

  it('shows deleted tombstones without edit/delete actions',async()=>{
    listTaskComments.mockResolvedValue({
      data:{items:[{...page.data.items[0],deletedAt:'2026-12-10T11:00:00.000Z',content:null}],
        pagination:page.data.pagination},
    });
    render(<TaskCommentsPanel taskId="task-1" currentUserId="user-1"/>);
    expect(await screen.findByText('This comment was deleted.')).toBeInTheDocument();
    expect(screen.queryByRole('button',{name:'Edit'})).not.toBeInTheDocument();
    expect(screen.queryByRole('button',{name:'Delete'})).not.toBeInTheDocument();
  });

  it('shows API failures as accessible alerts',async()=>{
    listTaskComments.mockRejectedValue(new Error('Network unavailable'));
    render(<TaskCommentsPanel taskId="task-1" currentUserId="user-1"/>);
    expect(await screen.findByRole('alert')).toHaveTextContent('Network unavailable');
  });

  it('allows organization moderators to delete comments',async()=>{
    const user=userEvent.setup();
    vi.spyOn(window,'confirm').mockReturnValue(true);
    render(<TaskCommentsPanel taskId="task-1" currentUserId="another-user" canModerate/>);
    await screen.findByText('Initial comment');
    await user.click(screen.getByRole('button',{name:'Delete'}));
    await waitFor(()=>expect(deleteTaskComment).toHaveBeenCalledWith('comment-1'));
  });
});
